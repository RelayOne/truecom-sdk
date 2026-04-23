"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DPoPManager = void 0;
const jose_1 = require("jose");
const errors_1 = require("./errors");
const VALID_ENVIRONMENTS = ['cloud', 'airgapped'];
function assertValidEnvironment(environment) {
    if (!VALID_ENVIRONMENTS.includes(environment)) {
        throw new errors_1.TrustplaneError('INVALID_ENVIRONMENT', `Invalid environment "${environment}". Must be one of: ${VALID_ENVIRONMENTS.join(', ')}.`);
    }
}
class DPoPManager {
    privateKey;
    publicJwk;
    clockOffsetMs = 0;
    serverNonces = new Map();
    nonceTtlMs = 30_000;
    maxClockOffsetMs;
    constructor(privateKey, publicJwk, environment) {
        this.privateKey = privateKey;
        this.publicJwk = publicJwk;
        this.maxClockOffsetMs = environment === 'airgapped' ? 300_000 : 60_000;
    }
    static async create(environment = 'cloud') {
        assertValidEnvironment(environment);
        const { privateKey, publicKey } = await (0, jose_1.generateKeyPair)('ES256');
        const jwk = await (0, jose_1.exportJWK)(publicKey);
        return new DPoPManager(privateKey, jwk, environment);
    }
    /**
     * Import a DPoP key from a JWK.
     * WARNING: The caller-supplied JWK is trusted without additional binding validation.
     * Production deployments MUST verify the JWK is bound to the expected agent identity
     * (e.g., via SVID) before using it for proof generation.
     */
    static async fromJwk(jwk, environment = 'cloud') {
        assertValidEnvironment(environment);
        let privateKey;
        try {
            privateKey = await (0, jose_1.importJWK)(jwk, 'ES256');
        }
        catch (error) {
            throw new errors_1.TrustplaneError('INVALID_JWK', `Failed to import JWK: ${error.message}`);
        }
        const { d: _d, ...publicJwk } = jwk;
        return new DPoPManager(privateKey, publicJwk, environment);
    }
    /** Allowlist of valid HTTP methods for DPoP proof generation (RFC 7231 / RFC 5789). */
    static VALID_HTTP_METHODS = new Set([
        'GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'HEAD', 'OPTIONS',
    ]);
    async generateProof(method, uri, accessToken) {
        // Validate HTTP method against allowlist before any await to prevent
        // injection of whitespace, control characters, or arbitrary strings.
        const upperMethod = method.toUpperCase();
        if (!DPoPManager.VALID_HTTP_METHODS.has(upperMethod)) {
            throw new errors_1.TrustplaneError('INVALID_HTTP_METHOD', `Invalid HTTP method: "${method}". Must be one of: ${[...DPoPManager.VALID_HTTP_METHODS].join(', ')}.`);
        }
        // Snapshot mutable instance state before the first await to prevent
        // a concurrent handleNonceHeader or handleTimeError call from modifying
        // these fields mid-proof, which would produce a proof with inconsistent state.
        const clockOffset = this.clockOffsetMs;
        const canonicalUri = this.canonicalizeUri(uri);
        const nonceEntry = this.serverNonces.get(canonicalUri);
        const nonce = nonceEntry && nonceEntry.expiresAt > Date.now() ? nonceEntry.nonce : undefined;
        const ath = await this.hashAccessToken(accessToken);
        const iat = Math.floor((Date.now() + clockOffset) / 1000);
        let jwt;
        try {
            const builder = new jose_1.SignJWT({
                jti: crypto.randomUUID(),
                htm: upperMethod,
                htu: canonicalUri,
                iat,
                ath,
                ...(nonce ? { nonce } : {}),
            })
                .setProtectedHeader({ typ: 'dpop+jwt', alg: 'ES256', jwk: this.publicJwk });
            jwt = await builder.sign(this.privateKey);
        }
        catch (error) {
            throw new errors_1.TrustplaneError('PROOF_SIGNING_FAILED', `DPoP proof signing failed: ${error.message}`);
        }
        return jwt;
    }
    canonicalizeUri(uri) {
        let url;
        try {
            url = new URL(uri);
        }
        catch {
            throw new errors_1.TrustplaneError('INVALID_URI', `Invalid URI: "${uri}"`);
        }
        // Lowercase host
        url.hostname = url.hostname.toLowerCase();
        // Remove default ports
        if ((url.protocol === 'https:' && url.port === '443') ||
            (url.protocol === 'http:' && url.port === '80')) {
            url.port = '';
        }
        // Sort query params
        const params = new URLSearchParams(url.search);
        const sorted = new URLSearchParams([...params.entries()].sort((a, b) => a[0].localeCompare(b[0])));
        url.search = sorted.toString();
        // Remove trailing slash (except root)
        let result = url.toString();
        if (result.endsWith('/') && url.pathname !== '/') {
            result = result.slice(0, -1);
        }
        // Handle root path trailing slash
        if (url.pathname === '/' && !url.search) {
            result = result.replace(/\/$/, '');
        }
        return result;
    }
    async hashAccessToken(token) {
        const encoder = new TextEncoder();
        const data = encoder.encode(token);
        const hash = await crypto.subtle.digest('SHA-256', data);
        return this.base64UrlEncode(new Uint8Array(hash));
    }
    base64UrlEncode(bytes) {
        const base64 = Buffer.from(bytes).toString('base64');
        return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }
    handleNonceHeader(nonce, endpoint) {
        const MAX_NONCE_LENGTH = 256;
        if (nonce.length > MAX_NONCE_LENGTH) {
            throw new errors_1.TrustplaneError('INVALID_SERVER_NONCE', `Server nonce exceeds maximum length of ${MAX_NONCE_LENGTH} characters.`);
        }
        this.serverNonces.set(endpoint, {
            nonce,
            expiresAt: Date.now() + this.nonceTtlMs,
        });
    }
    handleTimeError(serverTimeSecs) {
        if (!Number.isFinite(serverTimeSecs)) {
            throw new errors_1.TrustplaneError('INVALID_SERVER_TIME', `serverTimeSecs must be a finite number, got ${serverTimeSecs}.`);
        }
        const offsetMs = (serverTimeSecs * 1000) - Date.now();
        if (Math.abs(offsetMs) > this.maxClockOffsetMs) {
            throw new errors_1.ClockDriftError(offsetMs, this.maxClockOffsetMs);
        }
        this.clockOffsetMs = offsetMs;
    }
}
exports.DPoPManager = DPoPManager;
//# sourceMappingURL=dpop.js.map