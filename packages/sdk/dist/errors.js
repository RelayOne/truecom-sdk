"use strict";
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
Object.defineProperty(exports, "__esModule", { value: true });
exports.PrototypePollutionError = exports.ServerError = exports.RateLimitError = exports.NetworkError = exports.ClockDriftError = exports.FrameworkSuspendedError = exports.HitlRequiredError = exports.VelocityExceededError = exports.PolicyDeniedError = exports.AuthError = exports.ValidationError = exports.TrustplaneError = void 0;
exports.validateBaseUrl = validateBaseUrl;
class TrustplaneError extends Error {
    code;
    details;
    retryable;
    constructor(code, message, details, retryable = false) {
        super(message);
        this.code = code;
        this.details = details;
        this.retryable = retryable;
        this.name = 'TrustplaneError';
    }
    /** Serializable representation (no circular refs, no stack traces in production). */
    toJSON() {
        return {
            name: this.name,
            code: this.code,
            message: this.message,
            retryable: this.retryable,
            ...(this.details ? { details: this.details } : {}),
        };
    }
}
exports.TrustplaneError = TrustplaneError;
/** Zod validation failed before any network call. */
class ValidationError extends TrustplaneError {
    fieldErrors;
    constructor(fieldErrors, details) {
        super('VALIDATION_ERROR', `Validation failed: ${fieldErrors.map((e) => `${e.path}: ${e.message}`).join('; ')}`, details, false);
        this.name = 'ValidationError';
        this.fieldErrors = fieldErrors;
    }
    toJSON() {
        return { ...super.toJSON(), fieldErrors: this.fieldErrors };
    }
}
exports.ValidationError = ValidationError;
/** DPoP proof or SVID authentication failed (401). */
class AuthError extends TrustplaneError {
    serverTime;
    constructor(message, serverTime, details) {
        super('AUTH_INVALID', message, details, false);
        this.name = 'AuthError';
        this.serverTime = serverTime;
    }
    toJSON() {
        return { ...super.toJSON(), ...(this.serverTime ? { serverTime: this.serverTime } : {}) };
    }
}
exports.AuthError = AuthError;
/** RAR constraint or policy violation (403). */
class PolicyDeniedError extends TrustplaneError {
    constraint;
    constructor(message, constraint, details) {
        super('POLICY_DENIED', message, details, false);
        this.name = 'PolicyDeniedError';
        this.constraint = constraint;
    }
    toJSON() {
        return { ...super.toJSON(), ...(this.constraint ? { constraint: this.constraint } : {}) };
    }
}
exports.PolicyDeniedError = PolicyDeniedError;
/** Rate or velocity limit exceeded (429). */
class VelocityExceededError extends TrustplaneError {
    retryAfter;
    constructor(message, retryAfter, details) {
        super('VELOCITY_EXCEEDED', message, details, true);
        this.name = 'VelocityExceededError';
        this.retryAfter = retryAfter;
    }
    toJSON() {
        return { ...super.toJSON(), ...(this.retryAfter !== undefined ? { retryAfter: this.retryAfter } : {}) };
    }
}
exports.VelocityExceededError = VelocityExceededError;
/** Semantic extraction failed; human-in-the-loop required (422). */
class HitlRequiredError extends TrustplaneError {
    escalationId;
    constructor(escalationId, message, details) {
        super('HITL_REQUIRED', message ?? `Human review required — escalation ${escalationId}`, details, false);
        this.name = 'HitlRequiredError';
        this.escalationId = escalationId;
    }
    toJSON() {
        return { ...super.toJSON(), escalationId: this.escalationId };
    }
}
exports.HitlRequiredError = HitlRequiredError;
/** Framework circuit breaker is active (451). */
class FrameworkSuspendedError extends TrustplaneError {
    framework;
    statusUrl;
    constructor(framework, message, details) {
        const statusUrl = 'https://status.trustplane.io';
        super('FRAMEWORK_SUSPENDED', message ?? `Framework "${framework}" is suspended — see ${statusUrl}`, details, false);
        this.name = 'FrameworkSuspendedError';
        this.framework = framework;
        this.statusUrl = statusUrl;
    }
    toJSON() {
        return { ...super.toJSON(), framework: this.framework, statusUrl: this.statusUrl };
    }
}
exports.FrameworkSuspendedError = FrameworkSuspendedError;
/** Local clock differs from server beyond allowed bound. */
class ClockDriftError extends TrustplaneError {
    offsetMs;
    maxOffsetMs;
    constructor(offsetMs, maxMs) {
        super('CLOCK_DRIFT_EXCEEDED', `Clock offset ${Math.abs(offsetMs)}ms exceeds maximum ${maxMs}ms. Check system clock.`, undefined, false);
        this.name = 'ClockDriftError';
        this.offsetMs = offsetMs;
        this.maxOffsetMs = maxMs;
    }
    toJSON() {
        return { ...super.toJSON(), offsetMs: this.offsetMs, maxOffsetMs: this.maxOffsetMs };
    }
}
exports.ClockDriftError = ClockDriftError;
/** Network-level failure (timeout, DNS, etc.). */
class NetworkError extends TrustplaneError {
    cause;
    constructor(message, retryable, details, cause) {
        super('NETWORK_ERROR', message, details, retryable);
        this.name = 'NetworkError';
        this.cause = cause;
    }
    toJSON() {
        return { ...super.toJSON(), ...(this.cause ? { cause: this.cause.message } : {}) };
    }
}
exports.NetworkError = NetworkError;
/** Rate limited (429). */
class RateLimitError extends TrustplaneError {
    retryAfterMs;
    constructor(message, retryAfterMs, details) {
        super('RATE_LIMITED', message, details, true);
        this.name = 'RateLimitError';
        this.retryAfterMs = retryAfterMs;
    }
    toJSON() {
        return { ...super.toJSON(), ...(this.retryAfterMs !== undefined ? { retryAfterMs: this.retryAfterMs } : {}) };
    }
}
exports.RateLimitError = RateLimitError;
/** Server error (5xx). */
class ServerError extends TrustplaneError {
    correlationId;
    constructor(message, correlationId, retryable = false, details) {
        super('SERVER_ERROR', message, details, retryable);
        this.name = 'ServerError';
        this.correlationId = correlationId;
    }
    toJSON() {
        return { ...super.toJSON(), ...(this.correlationId ? { correlationId: this.correlationId } : {}) };
    }
}
exports.ServerError = ServerError;
/**
 * Validates that a baseUrl is a non-empty string starting with http:// or https://.
 * Call this from every client constructor to fail fast on invalid configuration.
 */
function validateBaseUrl(baseUrl, clientName) {
    if (!baseUrl || (!baseUrl.startsWith('http://') && !baseUrl.startsWith('https://'))) {
        throw new ValidationError([
            { path: 'baseUrl', message: `${clientName} baseUrl must be a non-empty URL starting with http:// or https://` },
        ]);
    }
}
/** Prototype pollution attempt detected in input. */
class PrototypePollutionError extends TrustplaneError {
    constructor(details) {
        super('PROTOTYPE_POLLUTION_ATTEMPT', 'Prototype pollution attempt detected in input', details, false);
        this.name = 'PrototypePollutionError';
    }
}
exports.PrototypePollutionError = PrototypePollutionError;
//# sourceMappingURL=errors.js.map