import {
  sanitizeForLogging,
  validateNoPrototypePollution,
  TrustplaneConfigSchema,
  IdentityProvisionSchema,
  IdentityResponseSchema,
  PaymentResponseSchema,
  AuditResponseSchema,
} from '../src/schemas';

// ---------------------------------------------------------------------------
// sanitizeForLogging
// ---------------------------------------------------------------------------
describe('sanitizeForLogging', () => {
  it('redacts fields matching "token"', () => {
    const result = sanitizeForLogging({ access_token: 'secret123' });
    expect(result).toContain('[REDACTED]');
    expect(result).not.toContain('secret123');
  });

  it('redacts fields matching "key"', () => {
    const result = sanitizeForLogging({ apiKey: 'my-key' });
    expect(result).toContain('[REDACTED]');
    expect(result).not.toContain('my-key');
  });

  it('redacts fields matching "secret"', () => {
    const result = sanitizeForLogging({ client_secret: 'shh' });
    expect(result).toContain('[REDACTED]');
    expect(result).not.toContain('shh');
  });

  it('redacts fields matching "password"', () => {
    const result = sanitizeForLogging({ password: 'hunter2' });
    expect(result).toContain('[REDACTED]');
    expect(result).not.toContain('hunter2');
  });

  it('redacts fields matching "credential"', () => {
    const result = sanitizeForLogging({ credential: 'cred-abc' });
    expect(result).toContain('[REDACTED]');
    expect(result).not.toContain('cred-abc');
  });

  it('redacts fields matching "svid"', () => {
    const result = sanitizeForLogging({ svid_cert: 'x509data' });
    expect(result).toContain('[REDACTED]');
  });

  it('redacts fields matching "certificate"', () => {
    const result = sanitizeForLogging({ certificate: 'pem-data' });
    expect(result).toContain('[REDACTED]');
  });

  it('redacts fields matching "private"', () => {
    const result = sanitizeForLogging({ privateKey: 'rsa-key' });
    expect(result).toContain('[REDACTED]');
  });

  it('redacts fields matching "authorization"', () => {
    const result = sanitizeForLogging({ authorization: 'Bearer xyz' });
    expect(result).toContain('[REDACTED]');
  });

  it('preserves non-sensitive fields', () => {
    const result = sanitizeForLogging({ name: 'agent-1', status: 'active' });
    const parsed = JSON.parse(result);
    expect(parsed.name).toBe('agent-1');
    expect(parsed.status).toBe('active');
  });

  it('handles deeply nested objects', () => {
    const input = {
      level1: {
        level2: {
          level3: {
            api_token: 'deep-secret',
            safe: 'visible',
          },
        },
      },
    };
    const result = sanitizeForLogging(input);
    expect(result).not.toContain('deep-secret');
    const parsed = JSON.parse(result);
    expect(parsed.level1.level2.level3.api_token).toBe('[REDACTED]');
    expect(parsed.level1.level2.level3.safe).toBe('visible');
  });

  it('handles max depth (>20 levels) by returning [MAX_DEPTH_EXCEEDED]', () => {
    // Build a 22-level deep object
    let obj: any = { value: 'deep' };
    for (let i = 0; i < 22; i++) {
      obj = { nested: obj };
    }
    const result = sanitizeForLogging(obj);
    expect(result).toContain('[MAX_DEPTH_EXCEEDED]');
  });

  it('handles arrays', () => {
    const input = [{ token: 'secret' }, { name: 'safe' }];
    const result = sanitizeForLogging(input);
    const parsed = JSON.parse(result);
    expect(parsed[0].token).toBe('[REDACTED]');
    expect(parsed[1].name).toBe('safe');
  });

  it('handles arrays with nested sensitive fields', () => {
    const input = { items: [{ password: 'x' }, { password: 'y' }] };
    const result = sanitizeForLogging(input);
    const parsed = JSON.parse(result);
    expect(parsed.items[0].password).toBe('[REDACTED]');
    expect(parsed.items[1].password).toBe('[REDACTED]');
  });

  it('handles null', () => {
    const result = sanitizeForLogging(null);
    expect(result).toBe('null');
  });

  it('handles undefined', () => {
    // JSON.stringify(undefined) returns the JS value undefined (not a string)
    const result = sanitizeForLogging(undefined);
    expect(result).toBeUndefined();
  });

  it('handles primitive string', () => {
    const result = sanitizeForLogging('hello');
    expect(result).toBe('"hello"');
  });

  it('handles primitive number', () => {
    const result = sanitizeForLogging(42);
    expect(result).toBe('42');
  });

  it('handles primitive boolean', () => {
    const result = sanitizeForLogging(true);
    expect(result).toBe('true');
  });

  it('handles circular refs via max depth', () => {
    const obj: Record<string, unknown> = {};
    obj.self = obj;
    const result = sanitizeForLogging(obj);
    // redactSensitiveFields recurses until depth > 20, then returns [MAX_DEPTH_EXCEEDED]
    // JSON.stringify succeeds because it's no longer truly circular after depth truncation
    expect(result).toContain('[MAX_DEPTH_EXCEEDED]');
  });

  it('is case-insensitive for sensitive key matching', () => {
    const result = sanitizeForLogging({ API_TOKEN: 'x', Password: 'y' });
    const parsed = JSON.parse(result);
    expect(parsed.API_TOKEN).toBe('[REDACTED]');
    expect(parsed.Password).toBe('[REDACTED]');
  });
});

// ---------------------------------------------------------------------------
// validateNoPrototypePollution
// ---------------------------------------------------------------------------
describe('validateNoPrototypePollution', () => {
  it('returns true for clean objects', () => {
    expect(validateNoPrototypePollution({ a: 1, b: 'two', c: { d: 3 } })).toBeTruthy();
  });

  it('returns true for null', () => {
    expect(validateNoPrototypePollution(null)).toBeTruthy();
  });

  it('returns true for undefined', () => {
    expect(validateNoPrototypePollution(undefined)).toBeTruthy();
  });

  it('returns true for primitives', () => {
    expect(validateNoPrototypePollution('string')).toBeTruthy();
    expect(validateNoPrototypePollution(42)).toBeTruthy();
    expect(validateNoPrototypePollution(true)).toBeTruthy();
  });

  it('detects __proto__ at top level', () => {
    const obj = JSON.parse('{"__proto__":{"isAdmin":true}}');
    expect(validateNoPrototypePollution(obj)).toBe(false);
  });

  it('detects constructor at top level', () => {
    const obj = JSON.parse('{"constructor":{"prototype":{"isAdmin":true}}}');
    expect(validateNoPrototypePollution(obj)).toBe(false);
  });

  it('detects prototype at top level', () => {
    const obj = JSON.parse('{"prototype":{"isAdmin":true}}');
    expect(validateNoPrototypePollution(obj)).toBe(false);
  });

  it('detects __proto__ at nested depth', () => {
    const obj = JSON.parse('{"a":{"b":{"__proto__":{"x":1}}}}');
    expect(validateNoPrototypePollution(obj)).toBe(false);
  });

  it('detects constructor in deeply nested object', () => {
    const obj = JSON.parse('{"level1":{"level2":{"level3":{"constructor":{}}}}}');
    expect(validateNoPrototypePollution(obj)).toBe(false);
  });

  it('passes clean arrays', () => {
    expect(validateNoPrototypePollution([1, 'two', { safe: true }])).toBeTruthy();
  });

  it('detects pollution inside arrays', () => {
    const obj = JSON.parse('[{"ok":1},{"__proto__":{"bad":true}}]');
    expect(validateNoPrototypePollution(obj)).toBe(false);
  });

  it('detects pollution in nested array objects', () => {
    const obj = JSON.parse('{"items":[{"a":1},{"constructor":{}}]}');
    expect(validateNoPrototypePollution(obj)).toBe(false);
  });

  it('rejects overly deep objects (>20 levels)', () => {
    let obj: any = { value: 'deep' };
    for (let i = 0; i < 22; i++) {
      obj = { nested: obj };
    }
    expect(validateNoPrototypePollution(obj)).toBe(false);
  });

  it('accepts objects at exactly 20 levels', () => {
    let obj: any = { leaf: true };
    for (let i = 0; i < 19; i++) {
      obj = { n: obj };
    }
    // 20 levels deep (0-indexed from the outer object) should be ok
    expect(validateNoPrototypePollution(obj)).toBeTruthy();
  });

  it('returns true for empty object', () => {
    expect(validateNoPrototypePollution({})).toBeTruthy();
  });

  it('returns true for empty array', () => {
    expect(validateNoPrototypePollution([])).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// TrustplaneConfigSchema
// ---------------------------------------------------------------------------
describe('TrustplaneConfigSchema', () => {
  it('validates a complete valid config', () => {
    const result = TrustplaneConfigSchema.safeParse({
      spiffeId: 'spiffe://example.com/agent/test',
      framework: 'mcp',
      timeout: 5000,
    });
    expect(result.success).toBeTruthy();
  });

  it('applies defaults for apiEndpoint, framework, timeout', () => {
    const result = TrustplaneConfigSchema.parse({
      spiffeId: 'spiffe://example.com/agent/test',
    });
    expect(result.apiEndpoint).toBe('https://api.trustplane.io');
    expect(result.framework).toBe('direct');
    expect(result.timeout).toBe(10000);
  });

  it('rejects invalid spiffeId format', () => {
    const result = TrustplaneConfigSchema.safeParse({
      spiffeId: 'not-a-spiffe-id',
    });
    expect(result.success).toBe(false);
  });

  it('rejects invalid framework', () => {
    const result = TrustplaneConfigSchema.safeParse({
      spiffeId: 'spiffe://example.com/agent/test',
      framework: 'invalid-framework',
    });
    expect(result.success).toBe(false);
  });

  it('rejects timeout below 1000', () => {
    const result = TrustplaneConfigSchema.safeParse({
      spiffeId: 'spiffe://example.com/agent/test',
      timeout: 500,
    });
    expect(result.success).toBe(false);
  });

  it('rejects timeout above 30000', () => {
    const result = TrustplaneConfigSchema.safeParse({
      spiffeId: 'spiffe://example.com/agent/test',
      timeout: 60000,
    });
    expect(result.success).toBe(false);
  });

  it('rejects extra fields (strict mode)', () => {
    const result = TrustplaneConfigSchema.safeParse({
      spiffeId: 'spiffe://example.com/agent/test',
      extraField: 'bad',
    });
    expect(result.success).toBe(false);
  });

  it('accepts all valid framework values', () => {
    const frameworks = ['mcp', 'langchain', 'a2a', 'autogen', 'crewai', 'elizaos', 'bedrock', 'direct'];
    for (const fw of frameworks) {
      const result = TrustplaneConfigSchema.safeParse({
        spiffeId: 'spiffe://example.com/agent/test',
        framework: fw,
      });
      expect(result.success).toBeTruthy();
    }
  });
});

// ---------------------------------------------------------------------------
// IdentityProvisionSchema
// ---------------------------------------------------------------------------
describe('IdentityProvisionSchema', () => {
  const validProvision = {
    organization_id: '550e8400-e29b-41d4-a716-446655440000',
    agent_name: 'test-agent',
    delegation_chain: 'chain-data',
    rar_constraints: {
      max_amount: 1000,
      currency: 'USD',
    },
  };

  it('validates a complete valid provision', () => {
    const result = IdentityProvisionSchema.safeParse(validProvision);
    expect(result.success).toBeTruthy();
  });

  it('rejects non-UUID organization_id', () => {
    const result = IdentityProvisionSchema.safeParse({
      ...validProvision,
      organization_id: 'not-a-uuid',
    });
    expect(result.success).toBe(false);
  });

  it('rejects agent_name with invalid characters', () => {
    const result = IdentityProvisionSchema.safeParse({
      ...validProvision,
      agent_name: 'agent name with spaces!',
    });
    expect(result.success).toBe(false);
  });

  it('transforms currency to uppercase', () => {
    const result = IdentityProvisionSchema.parse({
      ...validProvision,
      rar_constraints: { max_amount: 100, currency: 'usd' },
    });
    expect(result.rar_constraints.currency).toBe('USD');
  });

  it('rejects invalid currency', () => {
    const result = IdentityProvisionSchema.safeParse({
      ...validProvision,
      rar_constraints: { max_amount: 100, currency: 'XYZ' },
    });
    expect(result.success).toBe(false);
  });

  it('rejects extra fields in rar_constraints (strict mode)', () => {
    const result = IdentityProvisionSchema.safeParse({
      ...validProvision,
      rar_constraints: { max_amount: 100, currency: 'USD', extra: 'bad' },
    });
    expect(result.success).toBe(false);
  });

  it('accepts optional vendor_allowlist', () => {
    const result = IdentityProvisionSchema.safeParse({
      ...validProvision,
      rar_constraints: {
        max_amount: 100,
        currency: 'USD',
        vendor_allowlist: ['did:webvh:vendor1'],
      },
    });
    expect(result.success).toBeTruthy();
  });

  it('accepts optional mcc_codes', () => {
    const result = IdentityProvisionSchema.safeParse({
      ...validProvision,
      rar_constraints: {
        max_amount: 100,
        currency: 'USD',
        mcc_codes: [5411, 5812],
      },
    });
    expect(result.success).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// IdentityResponseSchema
// ---------------------------------------------------------------------------
describe('IdentityResponseSchema', () => {
  const validResponse = {
    spiffe_id: 'spiffe://example.com/agent/test',
    access_token: 'eyJhbGciOiJFUzI1NiJ9.test',
    delegation_chain: {
      root: 'spiffe://example.com/root',
      depth: 1,
    },
    trust_tier: 2,
    expires_at: '2025-01-01T00:00:00Z',
  };

  it('validates a complete valid response', () => {
    const result = IdentityResponseSchema.safeParse(validResponse);
    expect(result.success).toBeTruthy();
  });

  it('rejects missing spiffe_id', () => {
    const { spiffe_id, ...rest } = validResponse;
    const result = IdentityResponseSchema.safeParse(rest);
    expect(result.success).toBe(false);
  });

  it('rejects missing access_token', () => {
    const { access_token, ...rest } = validResponse;
    const result = IdentityResponseSchema.safeParse(rest);
    expect(result.success).toBe(false);
  });

  it('rejects trust_tier outside 1-3 range', () => {
    expect(IdentityResponseSchema.safeParse({ ...validResponse, trust_tier: 0 }).success).toBe(false);
    expect(IdentityResponseSchema.safeParse({ ...validResponse, trust_tier: 4 }).success).toBe(false);
  });

  it('rejects invalid expires_at format', () => {
    const result = IdentityResponseSchema.safeParse({ ...validResponse, expires_at: 'not-a-date' });
    expect(result.success).toBe(false);
  });

  it('accepts optional delegation_chain fields', () => {
    const result = IdentityResponseSchema.safeParse({
      ...validResponse,
      delegation_chain: {
        depth: 0,
        scopes: ['pay', 'audit'],
        constraints: { max_amount: 100, currency: 'USD' },
      },
    });
    expect(result.success).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// PaymentResponseSchema
// ---------------------------------------------------------------------------
describe('PaymentResponseSchema', () => {
  const validPaymentResponse = {
    authorization_token: 'auth-token-jwt',
    receipt: {
      receipt_id: '550e8400-e29b-41d4-a716-446655440000',
      intent_id: '660e8400-e29b-41d4-a716-446655440001',
      authorization_token_hash: 'sha256:abc123',
      amount: '10.00',
      currency: 'USD',
      vendor_did: 'did:web:vendor.example.com',
      agent_id: 'spiffe://trustplane.io/agent/org/agent',
      timestamp: '2025-01-01T00:00:00Z',
      promise_of_batch_inclusion: true,
      nonce: 'random-nonce-value',
      signature: 'base64-encoded-signature',
    },
    settlement_status: 'pending',
  };

  it('validates a complete valid response', () => {
    const result = PaymentResponseSchema.safeParse(validPaymentResponse);
    expect(result.success).toBeTruthy();
  });

  it('rejects invalid settlement_status', () => {
    const result = PaymentResponseSchema.safeParse({
      ...validPaymentResponse,
      settlement_status: 'unknown',
    });
    expect(result.success).toBe(false);
  });

  it('accepts all valid settlement statuses', () => {
    for (const status of ['pending', 'settled', 'failed']) {
      const result = PaymentResponseSchema.safeParse({
        ...validPaymentResponse,
        settlement_status: status,
      });
      expect(result.success).toBeTruthy();
    }
  });

  it('rejects missing authorization_token', () => {
    const { authorization_token, ...rest } = validPaymentResponse;
    expect(PaymentResponseSchema.safeParse(rest).success).toBe(false);
  });

  it('rejects non-UUID receipt_id', () => {
    const result = PaymentResponseSchema.safeParse({
      ...validPaymentResponse,
      receipt: { ...validPaymentResponse.receipt, receipt_id: 'not-uuid' },
    });
    expect(result.success).toBe(false);
  });

  it('accepts optional estimated_settlement', () => {
    const result = PaymentResponseSchema.safeParse({
      ...validPaymentResponse,
      estimated_settlement: '2025-01-02T00:00:00Z',
    });
    expect(result.success).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// AuditResponseSchema
// ---------------------------------------------------------------------------
describe('AuditResponseSchema', () => {
  const validAuditResponse = {
    records: [
      {
        id: '550e8400-e29b-41d4-a716-446655440000',
        hash: 'sha256:abc',
        prev_hash: 'sha256:000',
        timestamp: '2025-01-01T00:00:00Z',
        delegation_chain: ['spiffe://example.com/root'],
        transaction: { amount: 100, currency: 'USD' },
        contributions: [
          {
            agent_spiffe_id: 'spiffe://example.com/agent/test',
            type: 'payment',
            payload: { approved: true },
            signature: 'sig-base64',
          },
        ],
      },
    ],
    total_count: 1,
    chain_valid: true,
  };

  it('validates a complete valid response', () => {
    const result = AuditResponseSchema.safeParse(validAuditResponse);
    expect(result.success).toBeTruthy();
  });

  it('rejects non-UUID record id', () => {
    const result = AuditResponseSchema.safeParse({
      ...validAuditResponse,
      records: [{ ...validAuditResponse.records[0], id: 'not-uuid' }],
    });
    expect(result.success).toBe(false);
  });

  it('rejects negative total_count', () => {
    const result = AuditResponseSchema.safeParse({
      ...validAuditResponse,
      total_count: -1,
    });
    expect(result.success).toBe(false);
  });

  it('accepts empty records array', () => {
    const result = AuditResponseSchema.safeParse({
      records: [],
      total_count: 0,
      chain_valid: true,
    });
    expect(result.success).toBeTruthy();
  });

  it('accepts optional merkle_proof', () => {
    const result = AuditResponseSchema.safeParse({
      ...validAuditResponse,
      merkle_proof: { root: 'sha256:root', path: [] },
    });
    expect(result.success).toBeTruthy();
  });

  it('accepts null merkle_proof', () => {
    const result = AuditResponseSchema.safeParse({
      ...validAuditResponse,
      merkle_proof: null,
    });
    expect(result.success).toBeTruthy();
  });

  it('accepts optional verification_url', () => {
    const result = AuditResponseSchema.safeParse({
      ...validAuditResponse,
      verification_url: 'https://verify.trustplane.io/abc',
    });
    expect(result.success).toBeTruthy();
  });

  it('accepts null verification_url', () => {
    const result = AuditResponseSchema.safeParse({
      ...validAuditResponse,
      verification_url: null,
    });
    expect(result.success).toBeTruthy();
  });
});
