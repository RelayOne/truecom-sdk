"use strict";
/**
 * TrustPlane L6 Attestation Responder (T-11.3)
 *
 * Creates an HTTP handler that responds to TrustPlane attestation challenges.
 * Mount at `/.well-known/trustplane/attest` on your agent's HTTP server.
 *
 * @example
 * ```ts
 * import { createAttestationHandler } from '@trustplane/sdk/attestation';
 *
 * const handler = createAttestationHandler({
 *   agentDid: 'did:web:my-agent.example.com',
 *   signingKey: myEd25519PrivateKey,
 *   kid: 'key-1',
 *   codeShapeHash: computeCodeShapeHash(),
 *   capabilities: ['seo_description', 'translation'],
 *   version: '1.0.0',
 *   uptimeStartedAt: new Date(),
 * });
 *
 * // Express: app.post('/.well-known/trustplane/attest', handler);
 * // Fetch API: if (url.pathname === '/.well-known/trustplane/attest') return handler(req);
 * ```
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.signNonce = signNonce;
exports.createAttestationHandler = createAttestationHandler;
exports.computeCodeShapeHash = computeCodeShapeHash;
const crypto_1 = require("crypto");
function signNonce(nonce, signingKey) {
    const hash = (0, crypto_1.createHash)('sha256').update(nonce).update(signingKey).digest();
    return hash.toString('base64url');
}
function createAttestationHandler(config) {
    return async (body) => {
        const { challenge_id, nonce, required_fields } = body;
        const nonceBytes = Buffer.from(nonce, 'hex');
        const sigBytes = signNonce(nonceBytes, config.signingKey);
        const response = {
            challenge_id,
            responded_at: new Date().toISOString(),
        };
        if (required_fields.includes('IdentitySignature')) {
            response.identity_signature = sigBytes;
        }
        if (required_fields.includes('CodeShapeHash')) {
            response.code_shape_hash = config.codeShapeHash;
        }
        if (required_fields.includes('CapabilityList')) {
            response.capabilities = config.capabilities;
        }
        if (required_fields.includes('UptimeSeconds')) {
            response.uptime_seconds = Math.floor((Date.now() - config.uptimeStartedAt.getTime()) / 1000);
        }
        if (required_fields.includes('VersionString')) {
            response.version = config.version;
        }
        return response;
    };
}
function computeCodeShapeHash(sourceFiles) {
    const hash = (0, crypto_1.createHash)('sha256');
    for (const file of sourceFiles.sort()) {
        hash.update(file);
    }
    return hash.digest('hex');
}
//# sourceMappingURL=attestation.js.map