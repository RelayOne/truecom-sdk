"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PrimitivesClient = exports.WrapParamsSchema = exports.DisputeParamsSchema = exports.SettleParamsSchema = exports.VerifyOutputParamsSchema = exports.HireParamsSchema = exports.DiscoverySpecSchema = void 0;
const zod_1 = require("zod");
// --- Zod schemas ---
exports.DiscoverySpecSchema = zod_1.z.object({
    capability: zod_1.z.string().min(1).max(256),
    minTrust: zod_1.z.number().min(0).max(1).optional(),
    maxPriceCents: zod_1.z.number().int().positive().optional(),
    requireFrameworks: zod_1.z.array(zod_1.z.string()).optional(),
    sovereigntyRequired: zod_1.z.boolean().optional(),
    tags: zod_1.z.array(zod_1.z.string()).optional(),
    limit: zod_1.z.number().int().min(1).max(100).default(20),
});
exports.HireParamsSchema = zod_1.z.object({
    provider: zod_1.z.string().regex(/^did:[a-z]+:.+/),
    task: zod_1.z.unknown(),
    maxCost: zod_1.z.object({ value: zod_1.z.string(), currency: zod_1.z.string().length(3) }),
    payFrom: zod_1.z.union([
        zod_1.z.literal('balance'),
        zod_1.z.literal('credit'),
        zod_1.z.object({
            rail: zod_1.z.enum(['x402', 'stripe']),
            wallet: zod_1.z.string().optional(),
            paymentMethodId: zod_1.z.string().optional(),
        }),
    ]),
    verification: zod_1.z.enum(['auto', 'manual', 'skip']).default('auto'),
    idempotencyKey: zod_1.z.string().min(8).max(128).optional(),
});
exports.VerifyOutputParamsSchema = zod_1.z.object({
    contractId: zod_1.z.string().uuid(),
    tier: zod_1.z.enum(['optimistic', 'challenged', 'arbitration']).default('optimistic'),
    output: zod_1.z.unknown(),
});
exports.SettleParamsSchema = zod_1.z.object({
    contractId: zod_1.z.string().uuid(),
    idempotencyKey: zod_1.z.string().min(8).max(128).optional(),
});
exports.DisputeParamsSchema = zod_1.z.object({
    contractId: zod_1.z.string().uuid(),
    code: zod_1.z.enum([
        'quality_shortfall', 'non_delivery', 'partial_delivery', 'spec_mismatch',
        'late_delivery', 'unauthorized_charge', 'fraud', 'pii_violation',
        'capability_misrepresentation', 'policy_violation', 'duplicate_charge',
        'wrong_counterparty', 'other',
    ]),
    evidence: zod_1.z.string().min(1).max(16_384),
});
exports.WrapParamsSchema = zod_1.z.object({
    rail: zod_1.z.enum(['x402', 'stripe', 'ap2', 'tap', 'mpp', 'acp']),
    endpoint: zod_1.z.string().url(),
    payment: zod_1.z.object({ amount: zod_1.z.string(), currency: zod_1.z.string() }),
    body: zod_1.z.unknown().optional(),
    headers: zod_1.z.record(zod_1.z.string()).optional(),
    method: zod_1.z.enum(['GET', 'POST', 'PUT', 'DELETE', 'PATCH']).default('POST'),
});
async function post(config, path, body) {
    const res = await fetch(`${config.baseUrl}${path}`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify(body),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'unknown' }));
        throw new Error(`TrustPlane API error ${res.status}: ${JSON.stringify(err)}`);
    }
    return res.json();
}
async function getRegistryEntry(config, providerDid) {
    try {
        const encodedDid = encodeURIComponent(providerDid);
        const res = await fetch(`${config.baseUrl}/v1/registry/did/${encodedDid}`, {
            headers: { 'Authorization': `Bearer ${config.apiKey}` },
        });
        if (!res.ok)
            return null;
        const data = await res.json();
        return {
            did: data.did,
            registryTier: data.registry_tier,
            trustScore: data.trust_score,
            controlPlane: data.control_plane ?? undefined,
        };
    }
    catch {
        return null;
    }
}
async function postToRouterCore(controlPlaneUrl, body, extraHeaders) {
    const url = `${controlPlaneUrl.replace(/\/$/, '')}/v1/chat/completions`;
    const res = await fetch(url, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            ...extraHeaders,
        },
        body: JSON.stringify(body),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'unknown' }));
        throw new Error(`Router-Core error ${res.status}: ${JSON.stringify(err)}`);
    }
    return res.json();
}
function mapHireResult(data) {
    return {
        contractId: data.contract_id,
        escrowId: data.escrow_id,
        feeEstimateCents: data.fee_estimate_cents,
        routeComplexity: data.route_complexity,
        status: data.status,
    };
}
class PrimitivesClient {
    config;
    constructor(config) {
        this.config = config;
    }
    async find(spec) {
        const validated = exports.DiscoverySpecSchema.parse(spec);
        const data = await post(this.config, '/v1/find', validated);
        return data.providers ?? [];
    }
    async hire(params) {
        const validated = exports.HireParamsSchema.parse(params);
        // B8: Lookup provider registry entry for control_plane routing
        const registryEntry = await getRegistryEntry(this.config, validated.provider);
        const cp = registryEntry?.controlPlane;
        const body = {
            provider_did: validated.provider,
            task: validated.task,
            max_cost_cents: parseInt(validated.maxCost.value, 10) * 100,
            currency: validated.maxCost.currency,
            pay_from: typeof validated.payFrom === 'string' ? validated.payFrom : validated.payFrom.rail,
            verification: validated.verification,
            idempotency_key: validated.idempotencyKey,
        };
        // Identity headers for Router-Core routing.
        // X-TrustPlane-Signature: BLOCKED(B8-SIG) — SDK doesn't hold signing key.
        const timestamp = Date.now().toString();
        const signatureHeaders = {
            'X-TrustPlane-DID': validated.provider,
            'X-TrustPlane-Timestamp': timestamp,
            'X-TrustPlane-Contract-ID': 'pre-contract',
        };
        if (cp && cp.enforcement === 'required' && cp.url) {
            const data = await postToRouterCore(cp.url, body, signatureHeaders);
            return mapHireResult(data);
        }
        if (cp && cp.enforcement === 'preferred' && cp.url) {
            try {
                const data = await postToRouterCore(cp.url, body, signatureHeaders);
                return mapHireResult(data);
            }
            catch {
                // fall through to direct path
            }
        }
        const data = await post(this.config, '/v1/hire', body);
        return mapHireResult(data);
    }
    async pay(contractId) {
        const data = await post(this.config, '/v1/pay', {
            contract_id: contractId,
        });
        return { authorizationToken: data.authorization_token };
    }
    async verifyOutput(contractId, output, opts) {
        const data = await post(this.config, '/v1/verify-output', {
            contract_id: contractId,
            tier: opts?.tier ?? 'optimistic',
            output,
        });
        return {
            contractId: data.contract_id,
            tier: data.tier,
            passed: data.passed,
            checks: data.checks,
        };
    }
    async settle(contractId, opts) {
        const data = await post(this.config, '/v1/settle', {
            contract_id: contractId,
            idempotency_key: opts?.idempotencyKey,
        });
        return {
            ticketId: data.ticket_id,
            contractId: data.contract_id,
            status: data.status,
            estimatedSettlementTime: data.estimated_settlement_time,
        };
    }
    async dispute(contractId, params) {
        exports.DisputeParamsSchema.parse({ contractId, ...params });
        const data = await post(this.config, '/v1/dispute', {
            contract_id: contractId,
            code: params.code,
            evidence: params.evidence,
        });
        return {
            disputeId: data.dispute_id,
            contractId: data.contract_id,
            code: data.code,
            state: data.state,
        };
    }
    async wrap(params) {
        const validated = exports.WrapParamsSchema.parse(params);
        const data = await post(this.config, '/v1/wrap', {
            rail: validated.rail,
            endpoint: validated.endpoint,
            amount_cents: parseInt(validated.payment.amount, 10) * 100,
            currency: validated.payment.currency,
            body: validated.body,
            headers: validated.headers,
            method: validated.method,
        });
        return {
            wrapId: data.wrap_id,
            status: data.status,
            rail: data.rail,
            reputationRecorded: data.reputation_recorded,
        };
    }
    async fetch(url, opts) {
        const data = await post(this.config, '/v1/fetch', {
            url,
            max_payment_cents: opts?.maxPaymentCents,
        });
        return { fetchId: data.fetch_id, status: data.status };
    }
}
exports.PrimitivesClient = PrimitivesClient;
//# sourceMappingURL=primitives.js.map