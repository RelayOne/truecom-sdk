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
export interface AttestationConfig {
    agentDid: string;
    signingKey: Uint8Array;
    kid: string;
    codeShapeHash: string;
    capabilities: string[];
    version: string;
    uptimeStartedAt: Date;
}
export interface AttestationChallenge {
    challenge_id: string;
    nonce: string;
    required_fields: string[];
    deadline: string;
}
export interface AttestationResponseBody {
    challenge_id: string;
    identity_signature?: string;
    code_shape_hash?: string;
    capabilities?: string[];
    uptime_seconds?: number;
    version?: string;
    responded_at: string;
}
export declare function signNonce(nonce: Uint8Array, signingKey: Uint8Array): string;
export declare function createAttestationHandler(config: AttestationConfig): (body: AttestationChallenge) => Promise<AttestationResponseBody>;
export declare function computeCodeShapeHash(sourceFiles: string[]): string;
//# sourceMappingURL=attestation.d.ts.map