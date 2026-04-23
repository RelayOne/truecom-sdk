"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TrustplaneClient = exports.IdentifyParamsSchema = exports.IdentifyConstraintsSchema = exports.VelocityLimitsSchema = exports.MoneyAmountSchema = void 0;
const zod_1 = require("zod");
const dpop_1 = require("./dpop");
const errors_1 = require("./errors");
const schemas_1 = require("./schemas");
/** Schema for a monetary amount with value and ISO 4217 currency code. */
exports.MoneyAmountSchema = zod_1.z.object({
    value: zod_1.z.number().nonnegative(),
    currency: zod_1.z.string().length(3), // ISO 4217
});
/** Schema for per-transaction, daily, and monthly spending velocity limits. */
exports.VelocityLimitsSchema = zod_1.z.object({
    perTransaction: zod_1.z.number().nonnegative(),
    daily: zod_1.z.number().nonnegative(),
    monthly: zod_1.z.number().nonnegative(),
});
/** Schema for agent provisioning constraints including spending limits and vendor allowlists. */
exports.IdentifyConstraintsSchema = zod_1.z.object({
    maxAmount: exports.MoneyAmountSchema,
    vendorAllowlist: zod_1.z.array(zod_1.z.string()).optional(),
    mccRestrictions: zod_1.z.array(zod_1.z.string()).optional(),
    velocityLimits: exports.VelocityLimitsSchema.optional(),
    timeWindow: zod_1.z.object({
        validFrom: zod_1.z.date(),
        validUntil: zod_1.z.date(),
    }).optional(),
}).strict().refine((data) => !data.timeWindow || data.timeWindow.validUntil > data.timeWindow.validFrom, { message: 'validUntil must be after validFrom' });
exports.IdentifyParamsSchema = zod_1.z.object({
    name: zod_1.z.string().min(1).max(256),
    scopes: zod_1.z.array(zod_1.z.string().min(1)).min(1),
    constraints: exports.IdentifyConstraintsSchema,
    org_id: zod_1.z.string().uuid().optional(),
}).strict();
/** Main SDK entry point for provisioning agent credentials via the Trustplane identity API. */
class TrustplaneClient {
    config;
    orgId;
    /** Stored Promise for DPoP initialization — assigned synchronously before the first await
     * so concurrent callers all await the same Promise and only one key pair is created. */
    dpopManagerPromise = null;
    constructor(config) {
        if (!config.apiKey)
            throw new Error('apiKey is required');
        if (config.baseUrl !== undefined) {
            if (config.baseUrl === '') {
                throw new errors_1.ValidationError([{ path: 'baseUrl', message: 'apiEndpoint must not be empty' }]);
            }
            if (!config.baseUrl.startsWith('http://') && !config.baseUrl.startsWith('https://')) {
                throw new errors_1.ValidationError([{ path: 'baseUrl', message: 'apiEndpoint must start with http:// or https://' }]);
            }
        }
        this.config = {
            baseUrl: 'https://api.trustplane.io',
            environment: 'cloud',
            ...config,
        };
        this.orgId = config.orgId;
    }
    /**
     * Returns the DPoPManager for this client, creating it exactly once.
     * The Promise is assigned synchronously before any await, so concurrent
     * callers all await the same Promise — preventing double-init races.
     */
    getDPoPManager() {
        if (!this.dpopManagerPromise) {
            // Assign synchronously (before the first await) so concurrent callers
            // share the same Promise and only one key pair is ever created.
            this.dpopManagerPromise = dpop_1.DPoPManager.create(this.config.environment ?? 'cloud');
        }
        return this.dpopManagerPromise;
    }
    /** Returns the configured Trustplane API base URL. */
    get baseUrl() {
        return this.config.baseUrl;
    }
    /** Returns the agent namespace with the identify method for provisioning credentials. */
    get agent() {
        return {
            identify: (params) => this.identify(params),
        };
    }
    async identify(params) {
        const validated = exports.IdentifyParamsSchema.parse(params);
        const dpop = await this.getDPoPManager();
        const baseUrl = this.config.baseUrl;
        const apiKey = this.config.apiKey;
        // Step 1: Exchange API key for access token (with DPoP proof for cnf.jkt binding)
        const exchangeUrl = `${baseUrl}/v1/auth/apikey-exchange`;
        const exchangeProof = await dpop.generateProof('POST', exchangeUrl, apiKey);
        const exchangeRes = await fetch(exchangeUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'DPoP': exchangeProof,
            },
            body: JSON.stringify({ api_key: apiKey }),
        });
        if (!exchangeRes.ok) {
            throw new errors_1.AuthError(`API key exchange failed: ${exchangeRes.status}`);
        }
        const exchangeRaw = await exchangeRes.json();
        if (!exchangeRaw || typeof exchangeRaw !== 'object' || typeof exchangeRaw.access_token !== 'string') {
            throw new errors_1.ServerError('Invalid API key exchange response: missing access_token');
        }
        const exchangeBody = exchangeRaw;
        const { access_token, dpop_nonce } = exchangeBody;
        if (dpop_nonce) {
            dpop.handleNonceHeader(dpop_nonce, `${baseUrl}/v1/auth/apikey-exchange`);
        }
        // Step 2: Provision agent credential
        const provisionUrl = `${baseUrl}/v1/agent/provision`;
        const proof = await dpop.generateProof('POST', provisionUrl, access_token);
        const provisionRes = await fetch(provisionUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `DPoP ${access_token}`,
                'DPoP': proof,
            },
            body: JSON.stringify({
                agent_name: validated.name,
                scopes: validated.scopes,
                max_amount: validated.constraints.maxAmount.value,
                currency: validated.constraints.maxAmount.currency,
                vendor_allowlist: validated.constraints.vendorAllowlist,
                mcc_restrictions: validated.constraints.mccRestrictions,
                velocity_limits: validated.constraints.velocityLimits ? {
                    per_transaction: validated.constraints.velocityLimits.perTransaction,
                    daily: validated.constraints.velocityLimits.daily,
                    monthly: validated.constraints.velocityLimits.monthly,
                } : undefined,
                time_window: validated.constraints.timeWindow ? {
                    valid_from: validated.constraints.timeWindow.validFrom,
                    valid_until: validated.constraints.timeWindow.validUntil,
                } : undefined,
                org_id: (() => {
                    const orgId = this.orgId ?? validated.org_id;
                    if (!orgId) {
                        throw new errors_1.ValidationError([{ path: 'org_id', message: 'org_id is required — set orgId in TrustplaneClient config or pass org_id in identify params' }]);
                    }
                    return orgId;
                })(),
            }),
        });
        if (!provisionRes.ok) {
            const status = provisionRes.status;
            if (status === 401)
                throw new errors_1.AuthError('Agent provision unauthorized');
            if (status === 403)
                throw new errors_1.PolicyDeniedError('Agent provision denied by policy', 'provision');
            if (status === 429)
                throw new errors_1.VelocityExceededError('Rate limited', undefined);
            throw new errors_1.ServerError(`Agent provision failed: ${status}`);
        }
        const rawResult = await provisionRes.json();
        const parsed = schemas_1.IdentityResponseSchema.safeParse(rawResult);
        if (!parsed.success) {
            throw new errors_1.ServerError(`Invalid provision response: ${parsed.error.message}`);
        }
        const result = parsed.data;
        // Handle DPoP nonce from response
        const nonce = provisionRes.headers.get('dpop-nonce');
        if (nonce) {
            dpop.handleNonceHeader(nonce, provisionUrl);
        }
        return {
            spiffeId: result.spiffe_id,
            accessToken: result.access_token,
            dpopManager: dpop,
            delegationChain: {
                rootId: result.delegation_chain.rootId ?? result.delegation_chain.root ?? '',
                depth: result.delegation_chain.depth,
            },
            // Safe cast: IdentityResponseSchema validates trust_tier as z.number().int().min(1).max(3)
            tier: result.trust_tier,
            expiresAt: new Date(result.expires_at),
            delegate: async () => {
                throw new errors_1.TrustplaneError('DELEGATION_NOT_CONFIGURED', 'Delegation requires explicit setup');
            },
        };
    }
}
exports.TrustplaneClient = TrustplaneClient;
//# sourceMappingURL=identity.js.map