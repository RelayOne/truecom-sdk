/**
 * Structured error types for the Trustplane SDK.
 *
 * Every error carries a machine-readable `code`, a human-readable `message`,
 * and an optional `details` bag. Subclasses map 1:1 to gateway error codes
 * so callers can switch on `instanceof` or `error.code`.
 *
 * All error constructors validate their own inputs — an error class that
 * accepts arbitrary strings in sensitive fields is itself an injection vector.
 * The `message` field is always a hardcoded template with interpolated safe
 * values (IDs, numbers), never raw server response text.
 */
export declare class TrustplaneError extends Error {
    code: string;
    details?: Record<string, unknown>;
    retryable: boolean;
    constructor(code: string, message: string, details?: Record<string, unknown>, retryable?: boolean);
    /** Serializable representation (no circular refs, no stack traces in production). */
    toJSON(): Record<string, unknown>;
}
/** Zod validation failed before any network call. */
export declare class ValidationError extends TrustplaneError {
    fieldErrors: Array<{
        path: string;
        message: string;
    }>;
    constructor(fieldErrors: Array<{
        path: string;
        message: string;
    }>, details?: Record<string, unknown>);
    toJSON(): Record<string, unknown>;
}
/** DPoP proof or SVID authentication failed (401). */
export declare class AuthError extends TrustplaneError {
    serverTime?: string;
    constructor(message: string, serverTime?: string, details?: Record<string, unknown>);
    toJSON(): Record<string, unknown>;
}
/** RAR constraint or policy violation (403). */
export declare class PolicyDeniedError extends TrustplaneError {
    constraint?: string;
    constructor(message: string, constraint?: string, details?: Record<string, unknown>);
    toJSON(): Record<string, unknown>;
}
/** Rate or velocity limit exceeded (429). */
export declare class VelocityExceededError extends TrustplaneError {
    retryAfter?: number;
    constructor(message: string, retryAfter?: number, details?: Record<string, unknown>);
    toJSON(): Record<string, unknown>;
}
/** Semantic extraction failed; human-in-the-loop required (422). */
export declare class HitlRequiredError extends TrustplaneError {
    escalationId: string;
    constructor(escalationId: string, message?: string, details?: Record<string, unknown>);
    toJSON(): Record<string, unknown>;
}
/** Framework circuit breaker is active (451). */
export declare class FrameworkSuspendedError extends TrustplaneError {
    framework: string;
    statusUrl: string;
    constructor(framework: string, message?: string, details?: Record<string, unknown>);
    toJSON(): Record<string, unknown>;
}
/** Local clock differs from server beyond allowed bound. */
export declare class ClockDriftError extends TrustplaneError {
    offsetMs: number;
    maxOffsetMs: number;
    constructor(offsetMs: number, maxMs: number);
    toJSON(): Record<string, unknown>;
}
/** Network-level failure (timeout, DNS, etc.). */
export declare class NetworkError extends TrustplaneError {
    cause?: Error;
    constructor(message: string, retryable: boolean, details?: Record<string, unknown>, cause?: Error);
    toJSON(): Record<string, unknown>;
}
/** Rate limited (429). */
export declare class RateLimitError extends TrustplaneError {
    retryAfterMs?: number;
    constructor(message: string, retryAfterMs?: number, details?: Record<string, unknown>);
    toJSON(): Record<string, unknown>;
}
/** Server error (5xx). */
export declare class ServerError extends TrustplaneError {
    correlationId?: string;
    constructor(message: string, correlationId?: string, retryable?: boolean, details?: Record<string, unknown>);
    toJSON(): Record<string, unknown>;
}
/**
 * Validates that a baseUrl is a non-empty string starting with http:// or https://.
 * Call this from every client constructor to fail fast on invalid configuration.
 */
export declare function validateBaseUrl(baseUrl: string, clientName: string): void;
/** Prototype pollution attempt detected in input. */
export declare class PrototypePollutionError extends TrustplaneError {
    constructor(details?: Record<string, unknown>);
}
//# sourceMappingURL=errors.d.ts.map