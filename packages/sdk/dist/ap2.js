"use strict";
/**
 * @trustplane/sdk — Google Agent Payments Protocol (AP2) client
 *
 * Provides cryptographic payment mandate management per the AP2 spec:
 * - issueMandate(): create a scoped, time-limited payment mandate
 * - verifyMandate(): verify a mandate's cryptographic signature
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.Ap2Client = void 0;
const errors_js_1 = require("./errors.js");
class Ap2Client {
    baseUrl;
    constructor(baseUrl) {
        (0, errors_js_1.validateBaseUrl)(baseUrl, 'Ap2Client');
        this.baseUrl = baseUrl;
    }
    /** Issue a cryptographic payment mandate per AP2 spec. */
    async issueMandate(credential, params) {
        const url = `${this.baseUrl}/v1/ap2/mandates`;
        const proof = await credential.dpopManager.generateProof('POST', url, credential.accessToken);
        const res = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `DPoP ${credential.accessToken}`,
                'DPoP': proof,
            },
            body: JSON.stringify({
                vendor_did: params.vendorDid,
                max_amount: params.maxAmount,
                currency: params.currency,
                scope: params.scope,
                ttl_secs: params.ttlSecs ?? 3600,
            }),
        });
        if (!res.ok) {
            if (res.status === 401)
                throw new errors_js_1.AuthError('AP2 mandate unauthorized');
            throw new errors_js_1.ServerError(`AP2 mandate failed: ${res.status}`);
        }
        const nonce = res.headers.get('dpop-nonce');
        if (nonce) {
            credential.dpopManager.handleNonceHeader(nonce, url);
        }
        const raw = await res.json();
        if (!raw || typeof raw !== 'object') {
            throw new errors_js_1.ServerError('Invalid AP2 mandate response: not an object');
        }
        const data = raw;
        if (typeof data.mandate_id !== 'string' || typeof data.signature !== 'string') {
            throw new errors_js_1.ServerError('Invalid AP2 mandate response: missing mandate_id or signature');
        }
        return {
            mandateId: data.mandate_id,
            agentDid: typeof data.agent_did === 'string' ? data.agent_did : '',
            vendorDid: typeof data.vendor_did === 'string' ? data.vendor_did : '',
            maxAmount: typeof data.max_amount === 'number' ? data.max_amount : 0,
            currency: typeof data.currency === 'string' ? data.currency : '',
            scope: typeof data.scope === 'string' ? data.scope : '',
            signature: data.signature,
            issuedAt: new Date(typeof data.issued_at === 'string' ? data.issued_at : new Date().toISOString()),
            expiresAt: new Date(typeof data.expires_at === 'string' ? data.expires_at : new Date().toISOString()),
        };
    }
    /** Verify a mandate's cryptographic signature. */
    async verifyMandate(mandateId) {
        const res = await fetch(`${this.baseUrl}/v1/ap2/mandates/${encodeURIComponent(mandateId)}/verify`, {
            headers: { 'Accept': 'application/json' },
        });
        if (!res.ok)
            throw new errors_js_1.TrustplaneError('AP2_VERIFY_FAILED', `Mandate verification failed: ${res.status}`);
        const raw = await res.json();
        if (!raw || typeof raw !== 'object') {
            throw new errors_js_1.TrustplaneError('AP2_VERIFY_FAILED', 'Invalid verify response: not an object');
        }
        const data = raw;
        return {
            valid: typeof data.valid === 'boolean' ? data.valid : false,
            expired: typeof data.expired === 'boolean' ? data.expired : false,
        };
    }
}
exports.Ap2Client = Ap2Client;
//# sourceMappingURL=ap2.js.map