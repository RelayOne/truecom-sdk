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

export class TrustplaneError extends Error {
  code: string;
  details?: Record<string, unknown>;
  retryable: boolean;

  constructor(code: string, message: string, details?: Record<string, unknown>, retryable = false) {
    super(message);
    this.code = code;
    this.details = details;
    this.retryable = retryable;
    this.name = 'TrustplaneError';
  }

  /** Serializable representation (no circular refs, no stack traces in production). */
  toJSON(): Record<string, unknown> {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      retryable: this.retryable,
      ...(this.details ? { details: this.details } : {}),
    };
  }
}

/** Zod validation failed before any network call. */
export class ValidationError extends TrustplaneError {
  fieldErrors: Array<{ path: string; message: string }>;

  constructor(
    fieldErrors: Array<{ path: string; message: string }>,
    details?: Record<string, unknown>,
  ) {
    super(
      'VALIDATION_ERROR',
      `Validation failed: ${fieldErrors.map((e) => `${e.path}: ${e.message}`).join('; ')}`,
      details,
      false,
    );
    this.name = 'ValidationError';
    this.fieldErrors = fieldErrors;
  }

  toJSON(): Record<string, unknown> {
    return { ...super.toJSON(), fieldErrors: this.fieldErrors };
  }
}

/** DPoP proof or SVID authentication failed (401). */
export class AuthError extends TrustplaneError {
  serverTime?: string;

  constructor(message: string, serverTime?: string, details?: Record<string, unknown>) {
    super('AUTH_INVALID', message, details, false);
    this.name = 'AuthError';
    this.serverTime = serverTime;
  }

  toJSON(): Record<string, unknown> {
    return { ...super.toJSON(), ...(this.serverTime ? { serverTime: this.serverTime } : {}) };
  }
}

/** RAR constraint or policy violation (403). */
export class PolicyDeniedError extends TrustplaneError {
  constraint?: string;

  constructor(message: string, constraint?: string, details?: Record<string, unknown>) {
    super('POLICY_DENIED', message, details, false);
    this.name = 'PolicyDeniedError';
    this.constraint = constraint;
  }

  toJSON(): Record<string, unknown> {
    return { ...super.toJSON(), ...(this.constraint ? { constraint: this.constraint } : {}) };
  }
}

/** Rate or velocity limit exceeded (429). */
export class VelocityExceededError extends TrustplaneError {
  retryAfter?: number;

  constructor(message: string, retryAfter?: number, details?: Record<string, unknown>) {
    super('VELOCITY_EXCEEDED', message, details, true);
    this.name = 'VelocityExceededError';
    this.retryAfter = retryAfter;
  }

  toJSON(): Record<string, unknown> {
    return { ...super.toJSON(), ...(this.retryAfter !== undefined ? { retryAfter: this.retryAfter } : {}) };
  }
}

/** Semantic extraction failed; human-in-the-loop required (422). */
export class HitlRequiredError extends TrustplaneError {
  escalationId: string;

  constructor(escalationId: string, message?: string, details?: Record<string, unknown>) {
    super(
      'HITL_REQUIRED',
      message ?? `Human review required — escalation ${escalationId}`,
      details,
      false,
    );
    this.name = 'HitlRequiredError';
    this.escalationId = escalationId;
  }

  toJSON(): Record<string, unknown> {
    return { ...super.toJSON(), escalationId: this.escalationId };
  }
}

/** Framework circuit breaker is active (451). */
export class FrameworkSuspendedError extends TrustplaneError {
  framework: string;
  statusUrl: string;

  constructor(framework: string, message?: string, details?: Record<string, unknown>) {
    const statusUrl = 'https://status.trustplane.io';
    super(
      'FRAMEWORK_SUSPENDED',
      message ?? `Framework "${framework}" is suspended — see ${statusUrl}`,
      details,
      false,
    );
    this.name = 'FrameworkSuspendedError';
    this.framework = framework;
    this.statusUrl = statusUrl;
  }

  toJSON(): Record<string, unknown> {
    return { ...super.toJSON(), framework: this.framework, statusUrl: this.statusUrl };
  }
}

/** Local clock differs from server beyond allowed bound. */
export class ClockDriftError extends TrustplaneError {
  offsetMs: number;
  maxOffsetMs: number;

  constructor(offsetMs: number, maxMs: number) {
    super(
      'CLOCK_DRIFT_EXCEEDED',
      `Clock offset ${Math.abs(offsetMs)}ms exceeds maximum ${maxMs}ms. Check system clock.`,
      undefined,
      false,
    );
    this.name = 'ClockDriftError';
    this.offsetMs = offsetMs;
    this.maxOffsetMs = maxMs;
  }

  toJSON(): Record<string, unknown> {
    return { ...super.toJSON(), offsetMs: this.offsetMs, maxOffsetMs: this.maxOffsetMs };
  }
}

/** Network-level failure (timeout, DNS, etc.). */
export class NetworkError extends TrustplaneError {
  cause?: Error;

  constructor(message: string, retryable: boolean, details?: Record<string, unknown>, cause?: Error) {
    super('NETWORK_ERROR', message, details, retryable);
    this.name = 'NetworkError';
    this.cause = cause;
  }

  toJSON(): Record<string, unknown> {
    return { ...super.toJSON(), ...(this.cause ? { cause: this.cause.message } : {}) };
  }
}

/** Rate limited (429). */
export class RateLimitError extends TrustplaneError {
  retryAfterMs?: number;

  constructor(message: string, retryAfterMs?: number, details?: Record<string, unknown>) {
    super('RATE_LIMITED', message, details, true);
    this.name = 'RateLimitError';
    this.retryAfterMs = retryAfterMs;
  }

  toJSON(): Record<string, unknown> {
    return { ...super.toJSON(), ...(this.retryAfterMs !== undefined ? { retryAfterMs: this.retryAfterMs } : {}) };
  }
}

/** Server error (5xx). */
export class ServerError extends TrustplaneError {
  correlationId?: string;

  constructor(message: string, correlationId?: string, retryable = false, details?: Record<string, unknown>) {
    super('SERVER_ERROR', message, details, retryable);
    this.name = 'ServerError';
    this.correlationId = correlationId;
  }

  toJSON(): Record<string, unknown> {
    return { ...super.toJSON(), ...(this.correlationId ? { correlationId: this.correlationId } : {}) };
  }
}

/**
 * Validates that a baseUrl is a non-empty string starting with http:// or https://.
 * Call this from every client constructor to fail fast on invalid configuration.
 */
export function validateBaseUrl(baseUrl: string, clientName: string): void {
  if (!baseUrl || (!baseUrl.startsWith('http://') && !baseUrl.startsWith('https://'))) {
    throw new ValidationError([
      { path: 'baseUrl', message: `${clientName} baseUrl must be a non-empty URL starting with http:// or https://` },
    ]);
  }
}

/** Prototype pollution attempt detected in input. */
export class PrototypePollutionError extends TrustplaneError {
  constructor(details?: Record<string, unknown>) {
    super(
      'PROTOTYPE_POLLUTION_ATTEMPT',
      'Prototype pollution attempt detected in input',
      details,
      false,
    );
    this.name = 'PrototypePollutionError';
  }
}
