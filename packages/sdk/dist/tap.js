"use strict";
/**
 * @trustplane/sdk — Visa Trusted Agent Protocol (TAP) client
 *
 * Provides HTTP message signing and verification per RFC 9421,
 * as specified by the Visa Trusted Agent Protocol:
 * - signRequest(): sign an outgoing HTTP request with TAP credentials
 * - verifySignature(): verify a TAP-signed request
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.TapClient = void 0;
const errors_js_1 = require("./errors.js");
class TapClient {
    baseUrl;
    constructor(baseUrl) {
        (0, errors_js_1.validateBaseUrl)(baseUrl, 'TapClient');
        this.baseUrl = baseUrl;
    }
    /** Sign an HTTP request with TAP credentials (RFC 9421). */
    async signRequest(params, credential) {
        const url = `${this.baseUrl}/v1/tap/sign`;
        const headers = { 'Content-Type': 'application/json' };
        if (credential) {
            const proof = await credential.dpopManager.generateProof('POST', url, credential.accessToken);
            headers['Authorization'] = `DPoP ${credential.accessToken}`;
            headers['DPoP'] = proof;
        }
        const res = await fetch(url, {
            method: 'POST',
            headers,
            body: JSON.stringify({
                method: params.method,
                url: params.url,
                body: params.body,
                agent_key_id: params.agentKeyId,
            }),
        });
        if (!res.ok)
            throw new errors_js_1.TrustplaneError('TAP_SIGN_FAILED', `TAP signing failed: ${res.status}`);
        const raw = await res.json();
        if (!raw || typeof raw !== 'object') {
            throw new errors_js_1.ServerError('Invalid TAP sign response: not an object');
        }
        const data = raw;
        if (typeof data.signature !== 'string' || typeof data.signature_input !== 'string') {
            throw new errors_js_1.TrustplaneError('TAP_SIGN_FAILED', 'Invalid TAP sign response: missing signature or signature_input');
        }
        return {
            signature: data.signature,
            signatureInput: data.signature_input,
            keyId: typeof data.key_id === 'string' ? data.key_id : '',
            signedAt: new Date(typeof data.signed_at === 'string' ? data.signed_at : new Date().toISOString()),
        };
    }
    /** Verify a TAP-signed request. */
    async verifySignature(signature, signatureInput, method, url, body, credential) {
        const verifyUrl = `${this.baseUrl}/v1/tap/verify`;
        const headers = { 'Content-Type': 'application/json' };
        if (credential) {
            const proof = await credential.dpopManager.generateProof('POST', verifyUrl, credential.accessToken);
            headers['Authorization'] = `DPoP ${credential.accessToken}`;
            headers['DPoP'] = proof;
        }
        const res = await fetch(verifyUrl, {
            method: 'POST',
            headers,
            body: JSON.stringify({ signature, signature_input: signatureInput, method, url, body }),
        });
        if (!res.ok)
            return false;
        const raw = await res.json();
        if (!raw || typeof raw !== 'object')
            return false;
        const data = raw;
        return data.valid === true;
    }
}
exports.TapClient = TapClient;
//# sourceMappingURL=tap.js.map