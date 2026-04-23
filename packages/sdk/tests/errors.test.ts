import {
  TrustplaneError,
  ValidationError,
  AuthError,
  PolicyDeniedError,
  VelocityExceededError,
  HitlRequiredError,
  FrameworkSuspendedError,
  ClockDriftError,
  NetworkError,
  RateLimitError,
  ServerError,
  PrototypePollutionError,
} from '../src/errors';

// ---------------------------------------------------------------------------
// TrustplaneError (base class)
// ---------------------------------------------------------------------------
describe('TrustplaneError', () => {
  it('sets code, message, name, and retryable', () => {
    const err = new TrustplaneError('TEST_CODE', 'test message', undefined, true);
    expect(err.code).toBe('TEST_CODE');
    expect(err.message).toBe('test message');
    expect(err.name).toBe('TrustplaneError');
    expect(err.retryable).toBe(true);
    expect(err).toBeInstanceOf(Error);
  });

  it('defaults retryable to false', () => {
    const err = new TrustplaneError('C', 'm');
    expect(err.retryable).toBe(false);
  });

  it('stores details when provided', () => {
    const details = { foo: 'bar' };
    const err = new TrustplaneError('C', 'm', details);
    expect(err.details).toEqual(details);
  });

  it('leaves details undefined when not provided', () => {
    const err = new TrustplaneError('C', 'm');
    expect(err.details).toBeUndefined();
  });

  it('toJSON() serializes correctly without details', () => {
    const err = new TrustplaneError('C', 'm');
    expect(err.toJSON()).toEqual({
      name: 'TrustplaneError',
      code: 'C',
      message: 'm',
      retryable: false,
    });
  });

  it('toJSON() includes details when present', () => {
    const err = new TrustplaneError('C', 'm', { x: 1 });
    expect(err.toJSON()).toEqual({
      name: 'TrustplaneError',
      code: 'C',
      message: 'm',
      retryable: false,
      details: { x: 1 },
    });
  });

  it('toJSON() does not include stack trace', () => {
    const err = new TrustplaneError('C', 'm');
    const json = err.toJSON();
    expect(json).not.toHaveProperty('stack');
  });
});

// ---------------------------------------------------------------------------
// ValidationError
// ---------------------------------------------------------------------------
describe('ValidationError', () => {
  const fieldErrors = [
    { path: 'name', message: 'required' },
    { path: 'amount', message: 'must be positive' },
  ];

  it('sets code, name, fieldErrors, and retryable=false', () => {
    const err = new ValidationError(fieldErrors);
    expect(err.code).toBe('VALIDATION_ERROR');
    expect(err.name).toBe('ValidationError');
    expect(err.retryable).toBe(false);
    expect(err.fieldErrors).toEqual(fieldErrors);
    expect(err.message).toContain('name: required');
    expect(err.message).toContain('amount: must be positive');
  });

  it('toJSON() includes fieldErrors', () => {
    const err = new ValidationError(fieldErrors, { extra: true });
    const json = err.toJSON();
    expect(json.fieldErrors).toEqual(fieldErrors);
    expect(json.code).toBe('VALIDATION_ERROR');
    expect(json.details).toEqual({ extra: true });
  });

  it('is instanceof TrustplaneError', () => {
    expect(new ValidationError([])).toBeInstanceOf(TrustplaneError);
  });

  it('handles empty fieldErrors array', () => {
    const err = new ValidationError([]);
    expect(err.fieldErrors).toEqual([]);
    expect(err.message).toContain('Validation failed');
  });

  it('message joins multiple field errors with semicolons', () => {
    const err = new ValidationError([
      { path: 'a', message: 'x' },
      { path: 'b', message: 'y' },
      { path: 'c', message: 'z' },
    ]);
    expect(err.message).toBe('Validation failed: a: x; b: y; c: z');
  });
});

// ---------------------------------------------------------------------------
// AuthError
// ---------------------------------------------------------------------------
describe('AuthError', () => {
  it('sets code, name, and serverTime', () => {
    const err = new AuthError('auth failed', '2024-01-01T00:00:00Z');
    expect(err.code).toBe('AUTH_INVALID');
    expect(err.name).toBe('AuthError');
    expect(err.retryable).toBe(false);
    expect(err.serverTime).toBe('2024-01-01T00:00:00Z');
  });

  it('toJSON() includes serverTime when present', () => {
    const err = new AuthError('m', '2024-01-01T00:00:00Z');
    expect(err.toJSON().serverTime).toBe('2024-01-01T00:00:00Z');
  });

  it('toJSON() omits serverTime when absent', () => {
    const err = new AuthError('m');
    expect(err.toJSON()).not.toHaveProperty('serverTime');
  });

  it('is instanceof TrustplaneError', () => {
    expect(new AuthError('m')).toBeInstanceOf(TrustplaneError);
  });

  it('stores details when provided', () => {
    const err = new AuthError('m', undefined, { hint: 'check token' });
    expect(err.details).toEqual({ hint: 'check token' });
  });
});

// ---------------------------------------------------------------------------
// PolicyDeniedError
// ---------------------------------------------------------------------------
describe('PolicyDeniedError', () => {
  it('sets code, name, and constraint', () => {
    const err = new PolicyDeniedError('denied', 'max_amount');
    expect(err.code).toBe('POLICY_DENIED');
    expect(err.name).toBe('PolicyDeniedError');
    expect(err.retryable).toBe(false);
    expect(err.constraint).toBe('max_amount');
  });

  it('toJSON() includes constraint when present', () => {
    const err = new PolicyDeniedError('m', 'c');
    expect(err.toJSON().constraint).toBe('c');
  });

  it('toJSON() omits constraint when absent', () => {
    const err = new PolicyDeniedError('m');
    expect(err.toJSON()).not.toHaveProperty('constraint');
  });

  it('is instanceof TrustplaneError', () => {
    expect(new PolicyDeniedError('m')).toBeInstanceOf(TrustplaneError);
  });
});

// ---------------------------------------------------------------------------
// VelocityExceededError
// ---------------------------------------------------------------------------
describe('VelocityExceededError', () => {
  it('sets code, name, retryable=true, and retryAfter', () => {
    const err = new VelocityExceededError('slow down', 30);
    expect(err.code).toBe('VELOCITY_EXCEEDED');
    expect(err.name).toBe('VelocityExceededError');
    expect(err.retryable).toBe(true);
    expect(err.retryAfter).toBe(30);
  });

  it('toJSON() includes retryAfter when present', () => {
    const err = new VelocityExceededError('m', 10);
    expect(err.toJSON().retryAfter).toBe(10);
  });

  it('toJSON() includes retryAfter when 0', () => {
    const err = new VelocityExceededError('m', 0);
    expect(err.toJSON().retryAfter).toBe(0);
  });

  it('toJSON() omits retryAfter when undefined', () => {
    const err = new VelocityExceededError('m');
    expect(err.toJSON()).not.toHaveProperty('retryAfter');
  });

  it('is instanceof TrustplaneError', () => {
    expect(new VelocityExceededError('m')).toBeInstanceOf(TrustplaneError);
  });
});

// ---------------------------------------------------------------------------
// HitlRequiredError
// ---------------------------------------------------------------------------
describe('HitlRequiredError', () => {
  it('sets code, name, escalationId, and default message', () => {
    const err = new HitlRequiredError('esc-123');
    expect(err.code).toBe('HITL_REQUIRED');
    expect(err.name).toBe('HitlRequiredError');
    expect(err.retryable).toBe(false);
    expect(err.escalationId).toBe('esc-123');
    expect(err.message).toContain('esc-123');
  });

  it('uses custom message when provided', () => {
    const err = new HitlRequiredError('esc-1', 'custom msg');
    expect(err.message).toBe('custom msg');
  });

  it('toJSON() includes escalationId', () => {
    const err = new HitlRequiredError('esc-1');
    expect(err.toJSON().escalationId).toBe('esc-1');
  });

  it('is instanceof TrustplaneError', () => {
    expect(new HitlRequiredError('e')).toBeInstanceOf(TrustplaneError);
  });

  it('stores details when provided', () => {
    const err = new HitlRequiredError('e', undefined, { severity: 'high' });
    expect(err.details).toEqual({ severity: 'high' });
  });
});

// ---------------------------------------------------------------------------
// FrameworkSuspendedError
// ---------------------------------------------------------------------------
describe('FrameworkSuspendedError', () => {
  it('sets code, name, framework, statusUrl, and default message', () => {
    const err = new FrameworkSuspendedError('mcp');
    expect(err.code).toBe('FRAMEWORK_SUSPENDED');
    expect(err.name).toBe('FrameworkSuspendedError');
    expect(err.retryable).toBe(false);
    expect(err.framework).toBe('mcp');
    expect(err.statusUrl).toBe('https://status.trustplane.io');
    expect(err.message).toContain('mcp');
    expect(err.message).toContain('https://status.trustplane.io');
  });

  it('uses custom message when provided', () => {
    const err = new FrameworkSuspendedError('langchain', 'custom');
    expect(err.message).toBe('custom');
    expect(err.framework).toBe('langchain');
  });

  it('toJSON() includes framework and statusUrl', () => {
    const json = new FrameworkSuspendedError('mcp').toJSON();
    expect(json.framework).toBe('mcp');
    expect(json.statusUrl).toBe('https://status.trustplane.io');
  });

  it('is instanceof TrustplaneError', () => {
    expect(new FrameworkSuspendedError('f')).toBeInstanceOf(TrustplaneError);
  });
});

// ---------------------------------------------------------------------------
// ClockDriftError
// ---------------------------------------------------------------------------
describe('ClockDriftError', () => {
  it('sets code, name, offsetMs, maxOffsetMs', () => {
    const err = new ClockDriftError(5000, 3000);
    expect(err.code).toBe('CLOCK_DRIFT_EXCEEDED');
    expect(err.name).toBe('ClockDriftError');
    expect(err.retryable).toBe(false);
    expect(err.offsetMs).toBe(5000);
    expect(err.maxOffsetMs).toBe(3000);
    expect(err.message).toContain('5000');
    expect(err.message).toContain('3000');
  });

  it('handles negative offset in message (uses Math.abs)', () => {
    const err = new ClockDriftError(-7000, 3000);
    expect(err.message).toContain('7000');
    expect(err.offsetMs).toBe(-7000);
  });

  it('toJSON() includes offsetMs and maxOffsetMs', () => {
    const json = new ClockDriftError(100, 200).toJSON();
    expect(json.offsetMs).toBe(100);
    expect(json.maxOffsetMs).toBe(200);
  });

  it('is instanceof TrustplaneError', () => {
    expect(new ClockDriftError(0, 0)).toBeInstanceOf(TrustplaneError);
  });
});

// ---------------------------------------------------------------------------
// NetworkError
// ---------------------------------------------------------------------------
describe('NetworkError', () => {
  it('sets code, name, retryable, and cause', () => {
    const cause = new Error('DNS failed');
    const err = new NetworkError('network issue', true, undefined, cause);
    expect(err.code).toBe('NETWORK_ERROR');
    expect(err.name).toBe('NetworkError');
    expect(err.retryable).toBe(true);
    expect(err.cause).toBe(cause);
  });

  it('toJSON() includes cause message when present', () => {
    const cause = new Error('timeout');
    const err = new NetworkError('m', false, undefined, cause);
    expect(err.toJSON().cause).toBe('timeout');
  });

  it('toJSON() omits cause when absent', () => {
    const err = new NetworkError('m', false);
    expect(err.toJSON()).not.toHaveProperty('cause');
  });

  it('can be non-retryable', () => {
    const err = new NetworkError('fatal', false);
    expect(err.retryable).toBe(false);
  });

  it('is instanceof TrustplaneError', () => {
    expect(new NetworkError('m', false)).toBeInstanceOf(TrustplaneError);
  });
});

// ---------------------------------------------------------------------------
// RateLimitError
// ---------------------------------------------------------------------------
describe('RateLimitError', () => {
  it('sets code, name, retryable=true, and retryAfterMs', () => {
    const err = new RateLimitError('rate limited', 5000);
    expect(err.code).toBe('RATE_LIMITED');
    expect(err.name).toBe('RateLimitError');
    expect(err.retryable).toBe(true);
    expect(err.retryAfterMs).toBe(5000);
  });

  it('toJSON() includes retryAfterMs when present', () => {
    expect(new RateLimitError('m', 100).toJSON().retryAfterMs).toBe(100);
  });

  it('toJSON() includes retryAfterMs when 0', () => {
    expect(new RateLimitError('m', 0).toJSON().retryAfterMs).toBe(0);
  });

  it('toJSON() omits retryAfterMs when undefined', () => {
    expect(new RateLimitError('m').toJSON()).not.toHaveProperty('retryAfterMs');
  });

  it('is instanceof TrustplaneError', () => {
    expect(new RateLimitError('m')).toBeInstanceOf(TrustplaneError);
  });
});

// ---------------------------------------------------------------------------
// ServerError
// ---------------------------------------------------------------------------
describe('ServerError', () => {
  it('sets code, name, correlationId, and retryable', () => {
    const err = new ServerError('server down', 'corr-123', true);
    expect(err.code).toBe('SERVER_ERROR');
    expect(err.name).toBe('ServerError');
    expect(err.retryable).toBe(true);
    expect(err.correlationId).toBe('corr-123');
  });

  it('defaults retryable to false', () => {
    const err = new ServerError('m');
    expect(err.retryable).toBe(false);
  });

  it('toJSON() includes correlationId when present', () => {
    expect(new ServerError('m', 'c1').toJSON().correlationId).toBe('c1');
  });

  it('toJSON() omits correlationId when absent', () => {
    expect(new ServerError('m').toJSON()).not.toHaveProperty('correlationId');
  });

  it('is instanceof TrustplaneError', () => {
    expect(new ServerError('m')).toBeInstanceOf(TrustplaneError);
  });

  it('stores details when provided', () => {
    const err = new ServerError('m', undefined, false, { status: 502 });
    expect(err.details).toEqual({ status: 502 });
  });
});

// ---------------------------------------------------------------------------
// PrototypePollutionError
// ---------------------------------------------------------------------------
describe('PrototypePollutionError', () => {
  it('sets code, name, message, and retryable=false', () => {
    const err = new PrototypePollutionError();
    expect(err.code).toBe('PROTOTYPE_POLLUTION_ATTEMPT');
    expect(err.name).toBe('PrototypePollutionError');
    expect(err.retryable).toBe(false);
    expect(err.message).toBe('Prototype pollution attempt detected in input');
  });

  it('accepts details', () => {
    const err = new PrototypePollutionError({ field: '__proto__' });
    expect(err.details).toEqual({ field: '__proto__' });
  });

  it('is instanceof TrustplaneError', () => {
    expect(new PrototypePollutionError()).toBeInstanceOf(TrustplaneError);
  });

  it('toJSON() serializes correctly', () => {
    const json = new PrototypePollutionError({ k: 'v' }).toJSON();
    expect(json.code).toBe('PROTOTYPE_POLLUTION_ATTEMPT');
    expect(json.details).toEqual({ k: 'v' });
  });

  it('toJSON() works without details', () => {
    const json = new PrototypePollutionError().toJSON();
    expect(json).not.toHaveProperty('details');
    expect(json.name).toBe('PrototypePollutionError');
  });
});

// ---------------------------------------------------------------------------
// validateBaseUrl (tested via TrustplaneClient constructor)
// ---------------------------------------------------------------------------
describe('validateBaseUrl (via TrustplaneClient constructor validation)', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { TrustplaneClient } = require('../src/identity');

  it('accepts valid https URL', () => {
    expect(() => new TrustplaneClient({ apiKey: 'k', baseUrl: 'https://api.example.com' })).not.toThrow();
  });

  it('accepts valid http URL', () => {
    expect(() => new TrustplaneClient({ apiKey: 'k', baseUrl: 'http://localhost:3000' })).not.toThrow();
  });

  it('uses default baseUrl when not specified', () => {
    const client = new TrustplaneClient({ apiKey: 'k' });
    expect(client.baseUrl).toBe('https://api.trustplane.io');
  });

  it('rejects empty baseUrl', () => {
    expect(() => new TrustplaneClient({ apiKey: 'k', baseUrl: '' })).toThrow(ValidationError);
  });

  it('rejects baseUrl without http/https', () => {
    expect(() => new TrustplaneClient({ apiKey: 'k', baseUrl: 'ftp://x.com' })).toThrow(ValidationError);
  });

  it('rejects baseUrl that is just a word', () => {
    expect(() => new TrustplaneClient({ apiKey: 'k', baseUrl: 'notaurl' })).toThrow(ValidationError);
  });

  it('rejects baseUrl with ws:// protocol', () => {
    expect(() => new TrustplaneClient({ apiKey: 'k', baseUrl: 'ws://example.com' })).toThrow(ValidationError);
  });
});
