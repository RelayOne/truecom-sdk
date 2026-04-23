/**
 * @trustplane/sdk — Visa Trusted Agent Protocol (TAP) client
 *
 * Provides HTTP message signing and verification per RFC 9421,
 * as specified by the Visa Trusted Agent Protocol:
 * - signRequest(): sign an outgoing HTTP request with TAP credentials
 * - verifySignature(): verify a TAP-signed request
 */
import type { AgentCredential } from './identity.js';
export interface TapSignatureParams {
    method: string;
    url: string;
    body?: string;
    agentKeyId: string;
}
export interface TapSignedRequest {
    signature: string;
    signatureInput: string;
    keyId: string;
    signedAt: Date;
}
export declare class TapClient {
    private baseUrl;
    constructor(baseUrl: string);
    /** Sign an HTTP request with TAP credentials (RFC 9421). */
    signRequest(params: TapSignatureParams, credential?: AgentCredential): Promise<TapSignedRequest>;
    /** Verify a TAP-signed request. */
    verifySignature(signature: string, signatureInput: string, method: string, url: string, body?: string, credential?: AgentCredential): Promise<boolean>;
}
//# sourceMappingURL=tap.d.ts.map