import type { JWK } from 'jose';
export declare class DPoPManager {
    private privateKey;
    private publicJwk;
    private clockOffsetMs;
    private serverNonces;
    private nonceTtlMs;
    private maxClockOffsetMs;
    private constructor();
    static create(environment?: string): Promise<DPoPManager>;
    /**
     * Import a DPoP key from a JWK.
     * WARNING: The caller-supplied JWK is trusted without additional binding validation.
     * Production deployments MUST verify the JWK is bound to the expected agent identity
     * (e.g., via SVID) before using it for proof generation.
     */
    static fromJwk(jwk: JWK, environment?: string): Promise<DPoPManager>;
    /** Allowlist of valid HTTP methods for DPoP proof generation (RFC 7231 / RFC 5789). */
    private static readonly VALID_HTTP_METHODS;
    generateProof(method: string, uri: string, accessToken: string): Promise<string>;
    canonicalizeUri(uri: string): string;
    private hashAccessToken;
    private base64UrlEncode;
    handleNonceHeader(nonce: string, endpoint: string): void;
    handleTimeError(serverTimeSecs: number): void;
}
//# sourceMappingURL=dpop.d.ts.map