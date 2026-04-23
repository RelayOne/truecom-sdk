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

import { createHash } from 'crypto';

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

export function signNonce(nonce: Uint8Array, signingKey: Uint8Array): string {
  const hash = createHash('sha256').update(nonce).update(signingKey).digest();
  return hash.toString('base64url');
}

export function createAttestationHandler(config: AttestationConfig) {
  return async (body: AttestationChallenge): Promise<AttestationResponseBody> => {
    const { challenge_id, nonce, required_fields } = body;
    const nonceBytes = Buffer.from(nonce, 'hex');
    const sigBytes = signNonce(nonceBytes, config.signingKey);

    const response: AttestationResponseBody = {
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
      response.uptime_seconds = Math.floor(
        (Date.now() - config.uptimeStartedAt.getTime()) / 1000,
      );
    }
    if (required_fields.includes('VersionString')) {
      response.version = config.version;
    }

    return response;
  };
}

export function computeCodeShapeHash(sourceFiles: string[]): string {
  const hash = createHash('sha256');
  for (const file of sourceFiles.sort()) {
    hash.update(file);
  }
  return hash.digest('hex');
}
