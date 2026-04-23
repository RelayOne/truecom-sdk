import { PaymentIntentSchema } from '../src/pay';
import { AuditQuerySchema } from '../src/audit';
import { IdentifyParamsSchema } from '../src/identity';
import { RegistrySearchParamsSchema } from '../src/registry';

describe('PaymentIntentSchema', () => {
  const validPayment = {
    to: 'did:webvh:example.com:vendor',
    amount: 100,
    currency: 'USD',
    reference: { type: 'PURCHASE_ORDER' as const, value: 'PO-12345' },
    idempotency_key: '550e8400-e29b-41d4-a716-446655440000',
  };

  it('accepts valid payment intent with number amount', () => {
    const result = PaymentIntentSchema.parse(validPayment);
    expect(result.to).toBe('did:webvh:example.com:vendor');
    expect(result.amount).toBe(100);
  });

  it('accepts valid payment intent with string amount', () => {
    const result = PaymentIntentSchema.parse({ ...validPayment, amount: '99.50' });
    expect(result.amount).toBe('99.50');
  });

  it('accepts micropayment amount 0.001', () => {
    const result = PaymentIntentSchema.parse({ ...validPayment, amount: 0.001 });
    expect(result.amount).toBe(0.001);
  });

  it('rejects amount: 0', () => {
    expect(() =>
      PaymentIntentSchema.parse({ ...validPayment, amount: 0 }),
    ).toThrow();
  });

  it('rejects amount: Infinity', () => {
    expect(() =>
      PaymentIntentSchema.parse({ ...validPayment, amount: Infinity }),
    ).toThrow();
  });

  it('rejects amount: NaN', () => {
    expect(() =>
      PaymentIntentSchema.parse({ ...validPayment, amount: NaN }),
    ).toThrow();
  });

  it('rejects negative amount', () => {
    expect(() =>
      PaymentIntentSchema.parse({ ...validPayment, amount: -5 }),
    ).toThrow();
  });

  it('rejects invalid DID in to field', () => {
    expect(() =>
      PaymentIntentSchema.parse({ ...validPayment, to: 'not-a-did' }),
    ).toThrow();
  });

  it('rejects DID methods other than webvh and web', () => {
    expect(() =>
      PaymentIntentSchema.parse({ ...validPayment, to: 'did:key:z6Mk...' }),
    ).toThrow();
  });

  it('rejects currency not in allowlist', () => {
    expect(() =>
      PaymentIntentSchema.parse({ ...validPayment, currency: 'XYZ' }),
    ).toThrow();
  });

  it('auto-uppercases lowercase currency', () => {
    const result = PaymentIntentSchema.parse({ ...validPayment, currency: 'usd' });
    expect(result.currency).toBe('USD');
  });

  it('rejects extra fields (strict mode)', () => {
    expect(() =>
      PaymentIntentSchema.parse({ ...validPayment, __proto__: {}, extraField: 'hack' }),
    ).toThrow();
  });

  it('rejects empty object — lists missing required fields', () => {
    const result = PaymentIntentSchema.safeParse({});
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((i) => i.path.join('.'));
      expect(paths).toContain('to');
      expect(paths).toContain('amount');
      expect(paths).toContain('currency');
      expect(paths).toContain('idempotency_key');
    }
  });

  it('reference is optional', () => {
    const { reference: _, ...noRef } = validPayment;
    const result = PaymentIntentSchema.parse(noRef);
    expect(result.reference).toBeUndefined();
  });

  it('requires idempotency_key', () => {
    const { idempotency_key: _, ...noKey } = validPayment;
    expect(() => PaymentIntentSchema.parse(noKey)).toThrow();
  });

  it('accepts optional context_id as UUID string', () => {
    const result = PaymentIntentSchema.parse({
      ...validPayment,
      context_id: '550e8400-e29b-41d4-a716-446655440000',
    });
    expect(result.context_id).toBe('550e8400-e29b-41d4-a716-446655440000');
  });
});

describe('AuditQuerySchema', () => {
  it('accepts query with transaction_id', () => {
    const result = AuditQuerySchema.parse({
      transaction_id: '550e8400-e29b-41d4-a716-446655440000',
    });
    expect(result.transaction_id).toBe('550e8400-e29b-41d4-a716-446655440000');
  });

  it('accepts query with context_id', () => {
    const result = AuditQuerySchema.parse({
      context_id: '550e8400-e29b-41d4-a716-446655440000',
    });
    expect(result.context_id).toBe('550e8400-e29b-41d4-a716-446655440000');
  });

  it('accepts query with time range', () => {
    const result = AuditQuerySchema.parse({
      from: '2026-03-01T00:00:00Z',
      to: '2026-03-23T00:00:00Z',
    });
    expect(result.from).toBe('2026-03-01T00:00:00Z');
    expect(result.to).toBe('2026-03-23T00:00:00Z');
  });

  it('rejects time range where from >= to', () => {
    const result = AuditQuerySchema.safeParse({
      from: '2026-03-23T00:00:00Z',
      to: '2026-03-01T00:00:00Z',
    });
    expect(result.success).toBe(false);
  });

  it('rejects query with no filter (requires at least one)', () => {
    const result = AuditQuerySchema.safeParse({});
    expect(result.success).toBe(false);
  });

  it('defaults include_receipt to true', () => {
    const result = AuditQuerySchema.parse({
      transaction_id: '550e8400-e29b-41d4-a716-446655440000',
    });
    expect(result.include_receipt).toBe(true);
  });

  it('defaults format to json', () => {
    const result = AuditQuerySchema.parse({
      transaction_id: '550e8400-e29b-41d4-a716-446655440000',
    });
    expect(result.format).toBe('json');
  });

  it('accepts spdx and cyclonedx formats', () => {
    for (const format of ['spdx', 'cyclonedx'] as const) {
      const result = AuditQuerySchema.parse({
        transaction_id: '550e8400-e29b-41d4-a716-446655440000',
        format,
      });
      expect(result.format).toBe(format);
    }
  });

  it('rejects extra fields (strict mode)', () => {
    const result = AuditQuerySchema.safeParse({
      transaction_id: '550e8400-e29b-41d4-a716-446655440000',
      malicious: 'payload',
    });
    expect(result.success).toBe(false);
  });
});

describe('IdentifyParamsSchema', () => {
  const validParams = {
    name: 'procurement-agent',
    scopes: ['pay:write', 'audit:read'],
    constraints: {
      maxAmount: { value: 10000, currency: 'USD' },
    },
  };

  it('accepts valid identify params', () => {
    const result = IdentifyParamsSchema.parse(validParams);
    expect(result.name).toBe('procurement-agent');
  });

  it('rejects empty name', () => {
    expect(() =>
      IdentifyParamsSchema.parse({ ...validParams, name: '' }),
    ).toThrow();
  });

  it('rejects empty scopes array', () => {
    expect(() =>
      IdentifyParamsSchema.parse({ ...validParams, scopes: [] }),
    ).toThrow();
  });

  it('rejects extra fields (strict mode)', () => {
    expect(() =>
      IdentifyParamsSchema.parse({ ...validParams, extra: 'nope' }),
    ).toThrow();
  });
});

describe('RegistrySearchParamsSchema', () => {
  it('accepts empty search params', () => {
    const result = RegistrySearchParamsSchema.parse({});
    expect(result).toEqual({});
  });

  it('accepts search with capability and tier', () => {
    const result = RegistrySearchParamsSchema.parse({
      capability: 'office-supplies',
      trustTier: 2,
    });
    expect(result.capability).toBe('office-supplies');
    expect(result.trustTier).toBe(2);
  });

  it('rejects invalid trust tier', () => {
    const result = RegistrySearchParamsSchema.safeParse({ trustTier: 4 });
    expect(result.success).toBe(false);
  });

  it('rejects extra fields (strict mode)', () => {
    const result = RegistrySearchParamsSchema.safeParse({ unknown: 'field' });
    expect(result.success).toBe(false);
  });
});
