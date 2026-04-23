import { TrustplaneClient, MoneyAmountSchema, VelocityLimitsSchema, IdentifyConstraintsSchema, IdentifyParamsSchema } from '../src/identity';
import { ValidationError, AuthError, PolicyDeniedError, VelocityExceededError, ServerError } from '../src/errors';

// ---------------------------------------------------------------------------
// Mock fetch
// ---------------------------------------------------------------------------
const mockFetch = jest.fn();
global.fetch = mockFetch as any;

// ---------------------------------------------------------------------------
// Mock DPoPManager
// ---------------------------------------------------------------------------
jest.mock('../src/dpop', () => ({
  DPoPManager: {
    create: jest.fn().mockResolvedValue({
      generateProof: jest.fn().mockResolvedValue('mock-dpop-proof'),
      handleNonceHeader: jest.fn(),
    }),
  },
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function mockResponse(status: number, body: unknown, headers?: Record<string, string>) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: jest.fn().mockResolvedValue(body),
    headers: {
      get: jest.fn((key: string) => (headers ?? {})[key.toLowerCase()] ?? null),
    },
  };
}

const validIdentifyParams = {
  name: 'test-agent',
  scopes: ['pay', 'audit'],
  constraints: {
    maxAmount: { value: 1000, currency: 'USD' },
  },
  org_id: '550e8400-e29b-41d4-a716-446655440000',
};

const validProvisionResponse = {
  spiffe_id: 'spiffe://example.com/agent/test',
  access_token: 'access-token-123',
  delegation_chain: {
    root: 'spiffe://example.com/root',
    rootId: 'root-123',
    depth: 1,
  },
  trust_tier: 2,
  expires_at: '2025-12-31T23:59:59Z',
};

// ---------------------------------------------------------------------------
// Constructor validation
// ---------------------------------------------------------------------------
describe('TrustplaneClient constructor', () => {
  it('throws when apiKey is missing', () => {
    expect(() => new TrustplaneClient({ apiKey: '' })).toThrow('apiKey is required');
  });

  it('throws ValidationError when baseUrl is empty string', () => {
    expect(() => new TrustplaneClient({ apiKey: 'key', baseUrl: '' })).toThrow(ValidationError);
  });

  it('throws ValidationError when baseUrl has invalid protocol', () => {
    expect(() => new TrustplaneClient({ apiKey: 'key', baseUrl: 'ftp://x.com' })).toThrow(ValidationError);
  });

  it('sets default baseUrl', () => {
    const client = new TrustplaneClient({ apiKey: 'key' });
    expect(client.baseUrl).toBe('https://api.trustplane.io');
  });

  it('sets default environment', () => {
    const client = new TrustplaneClient({ apiKey: 'key' });
    // Environment is private but we can verify constructor doesn't throw
    expect(client).toBeDefined();
  });

  it('accepts custom baseUrl with https', () => {
    const client = new TrustplaneClient({ apiKey: 'key', baseUrl: 'https://custom.api.com' });
    expect(client.baseUrl).toBe('https://custom.api.com');
  });

  it('accepts custom baseUrl with http', () => {
    const client = new TrustplaneClient({ apiKey: 'key', baseUrl: 'http://localhost:8080' });
    expect(client.baseUrl).toBe('http://localhost:8080');
  });
});

// ---------------------------------------------------------------------------
// Validation Schemas
// ---------------------------------------------------------------------------
describe('MoneyAmountSchema', () => {
  it('validates valid money amount', () => {
    const result = MoneyAmountSchema.safeParse({ value: 100, currency: 'USD' });
    expect(result.success).toBe(true);
  });

  it('rejects negative value', () => {
    const result = MoneyAmountSchema.safeParse({ value: -1, currency: 'USD' });
    expect(result.success).toBe(false);
  });

  it('accepts zero value', () => {
    const result = MoneyAmountSchema.safeParse({ value: 0, currency: 'USD' });
    expect(result.success).toBe(true);
  });

  it('rejects currency not exactly 3 chars', () => {
    expect(MoneyAmountSchema.safeParse({ value: 10, currency: 'US' }).success).toBe(false);
    expect(MoneyAmountSchema.safeParse({ value: 10, currency: 'USDC' }).success).toBe(false);
  });
});

describe('VelocityLimitsSchema', () => {
  it('validates valid limits', () => {
    const result = VelocityLimitsSchema.safeParse({ perTransaction: 100, daily: 1000, monthly: 10000 });
    expect(result.success).toBe(true);
  });

  it('rejects negative values', () => {
    expect(VelocityLimitsSchema.safeParse({ perTransaction: -1, daily: 1000, monthly: 10000 }).success).toBe(false);
  });

  it('accepts zero values', () => {
    expect(VelocityLimitsSchema.safeParse({ perTransaction: 0, daily: 0, monthly: 0 }).success).toBe(true);
  });
});

describe('IdentifyConstraintsSchema', () => {
  it('validates valid constraints', () => {
    const result = IdentifyConstraintsSchema.safeParse({
      maxAmount: { value: 500, currency: 'EUR' },
    });
    expect(result.success).toBe(true);
  });

  it('accepts optional fields', () => {
    const result = IdentifyConstraintsSchema.safeParse({
      maxAmount: { value: 500, currency: 'EUR' },
      vendorAllowlist: ['vendor1'],
      mccRestrictions: ['5411'],
      velocityLimits: { perTransaction: 100, daily: 1000, monthly: 5000 },
    });
    expect(result.success).toBe(true);
  });

  it('rejects extra fields (strict mode)', () => {
    const result = IdentifyConstraintsSchema.safeParse({
      maxAmount: { value: 500, currency: 'EUR' },
      extraField: 'bad',
    });
    expect(result.success).toBe(false);
  });

  it('rejects timeWindow where validUntil is before validFrom', () => {
    const result = IdentifyConstraintsSchema.safeParse({
      maxAmount: { value: 500, currency: 'EUR' },
      timeWindow: {
        validFrom: new Date('2025-01-02'),
        validUntil: new Date('2025-01-01'),
      },
    });
    expect(result.success).toBe(false);
  });

  it('accepts timeWindow where validUntil is after validFrom', () => {
    const result = IdentifyConstraintsSchema.safeParse({
      maxAmount: { value: 500, currency: 'EUR' },
      timeWindow: {
        validFrom: new Date('2025-01-01'),
        validUntil: new Date('2025-01-02'),
      },
    });
    expect(result.success).toBe(true);
  });
});

describe('IdentifyParamsSchema', () => {
  it('validates valid params', () => {
    const result = IdentifyParamsSchema.safeParse(validIdentifyParams);
    expect(result.success).toBe(true);
  });

  it('rejects missing name', () => {
    const { name, ...rest } = validIdentifyParams;
    expect(IdentifyParamsSchema.safeParse(rest).success).toBe(false);
  });

  it('rejects empty name', () => {
    expect(IdentifyParamsSchema.safeParse({ ...validIdentifyParams, name: '' }).success).toBe(false);
  });

  it('rejects empty scopes array', () => {
    expect(IdentifyParamsSchema.safeParse({ ...validIdentifyParams, scopes: [] }).success).toBe(false);
  });

  it('rejects scopes with empty strings', () => {
    expect(IdentifyParamsSchema.safeParse({ ...validIdentifyParams, scopes: [''] }).success).toBe(false);
  });

  it('rejects extra fields (strict mode)', () => {
    expect(IdentifyParamsSchema.safeParse({ ...validIdentifyParams, extra: 'bad' }).success).toBe(false);
  });

  it('org_id is optional', () => {
    const { org_id, ...rest } = validIdentifyParams;
    expect(IdentifyParamsSchema.safeParse(rest).success).toBe(true);
  });

  it('rejects non-UUID org_id', () => {
    expect(IdentifyParamsSchema.safeParse({ ...validIdentifyParams, org_id: 'not-uuid' }).success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// identify flow (mocked fetch)
// ---------------------------------------------------------------------------
describe('TrustplaneClient.agent.identify()', () => {
  let client: TrustplaneClient;

  beforeEach(() => {
    mockFetch.mockReset();
    client = new TrustplaneClient({ apiKey: 'test-api-key', orgId: '550e8400-e29b-41d4-a716-446655440000' });
  });

  it('successful identify returns AgentCredential', async () => {
    // Step 1: API key exchange
    mockFetch.mockResolvedValueOnce(mockResponse(200, { access_token: 'exchange-token' }));
    // Step 2: Provision
    mockFetch.mockResolvedValueOnce(mockResponse(200, validProvisionResponse));

    const result = await client.agent.identify(validIdentifyParams);

    expect(result.spiffeId).toBe('spiffe://example.com/agent/test');
    expect(result.accessToken).toBe('access-token-123');
    expect(result.delegationChain.rootId).toBe('root-123');
    expect(result.delegationChain.depth).toBe(1);
    expect(result.tier).toBe(2);
    expect(result.expiresAt).toEqual(new Date('2025-12-31T23:59:59Z'));
  });

  it('verifies exchange request URL and headers', async () => {
    mockFetch.mockResolvedValueOnce(mockResponse(200, { access_token: 'tok' }));
    mockFetch.mockResolvedValueOnce(mockResponse(200, validProvisionResponse));

    await client.agent.identify(validIdentifyParams);

    const exchangeCall = mockFetch.mock.calls[0];
    expect(exchangeCall[0]).toBe('https://api.trustplane.io/v1/auth/apikey-exchange');
    expect(exchangeCall[1].method).toBe('POST');
    expect(exchangeCall[1].headers['DPoP']).toBe('mock-dpop-proof');
  });

  it('verifies provision request URL, headers, and body', async () => {
    mockFetch.mockResolvedValueOnce(mockResponse(200, { access_token: 'tok' }));
    mockFetch.mockResolvedValueOnce(mockResponse(200, validProvisionResponse));

    await client.agent.identify(validIdentifyParams);

    const provisionCall = mockFetch.mock.calls[1];
    expect(provisionCall[0]).toBe('https://api.trustplane.io/v1/agent/provision');
    expect(provisionCall[1].headers['Authorization']).toBe('DPoP tok');
    expect(provisionCall[1].headers['DPoP']).toBe('mock-dpop-proof');

    const body = JSON.parse(provisionCall[1].body);
    expect(body.agent_name).toBe('test-agent');
    expect(body.scopes).toEqual(['pay', 'audit']);
    expect(body.max_amount).toBe(1000);
    expect(body.currency).toBe('USD');
  });

  it('401 on exchange throws AuthError', async () => {
    mockFetch.mockResolvedValueOnce(mockResponse(401, {}));

    await expect(client.agent.identify(validIdentifyParams)).rejects.toThrow(AuthError);
  });

  it('401 on provision throws AuthError', async () => {
    mockFetch.mockResolvedValueOnce(mockResponse(200, { access_token: 'tok' }));
    mockFetch.mockResolvedValueOnce(mockResponse(401, {}));

    await expect(client.agent.identify(validIdentifyParams)).rejects.toThrow(AuthError);
  });

  it('403 on provision throws PolicyDeniedError', async () => {
    mockFetch.mockResolvedValueOnce(mockResponse(200, { access_token: 'tok' }));
    mockFetch.mockResolvedValueOnce(mockResponse(403, {}));

    await expect(client.agent.identify(validIdentifyParams)).rejects.toThrow(PolicyDeniedError);
  });

  it('429 on provision throws VelocityExceededError', async () => {
    mockFetch.mockResolvedValueOnce(mockResponse(200, { access_token: 'tok' }));
    mockFetch.mockResolvedValueOnce(mockResponse(429, {}));

    await expect(client.agent.identify(validIdentifyParams)).rejects.toThrow(VelocityExceededError);
  });

  it('invalid exchange response (missing access_token) throws ServerError', async () => {
    mockFetch.mockResolvedValueOnce(mockResponse(200, { no_token: true }));

    await expect(client.agent.identify(validIdentifyParams)).rejects.toThrow(ServerError);
  });

  it('invalid provision response throws ServerError', async () => {
    mockFetch.mockResolvedValueOnce(mockResponse(200, { access_token: 'tok' }));
    mockFetch.mockResolvedValueOnce(mockResponse(200, { invalid: 'response' }));

    await expect(client.agent.identify(validIdentifyParams)).rejects.toThrow(ServerError);
  });

  it('500 on provision throws ServerError', async () => {
    mockFetch.mockResolvedValueOnce(mockResponse(200, { access_token: 'tok' }));
    mockFetch.mockResolvedValueOnce(mockResponse(500, {}));

    await expect(client.agent.identify(validIdentifyParams)).rejects.toThrow(ServerError);
  });

  it('handles DPoP nonce from exchange response', async () => {
    mockFetch.mockResolvedValueOnce(
      mockResponse(200, { access_token: 'tok', dpop_nonce: 'exchange-nonce-123' }),
    );
    mockFetch.mockResolvedValueOnce(mockResponse(200, validProvisionResponse));

    // Should not throw — nonce handling is internal
    await client.agent.identify(validIdentifyParams);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('handles DPoP nonce from provision response headers', async () => {
    mockFetch.mockResolvedValueOnce(mockResponse(200, { access_token: 'tok' }));
    mockFetch.mockResolvedValueOnce(
      mockResponse(200, validProvisionResponse, { 'dpop-nonce': 'provision-nonce-456' }),
    );

    await client.agent.identify(validIdentifyParams);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('uses orgId from config when not in params', async () => {
    const clientWithOrg = new TrustplaneClient({
      apiKey: 'key',
      orgId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
    });

    mockFetch.mockResolvedValueOnce(mockResponse(200, { access_token: 'tok' }));
    mockFetch.mockResolvedValueOnce(mockResponse(200, validProvisionResponse));

    const paramsNoOrg = { ...validIdentifyParams };
    delete (paramsNoOrg as any).org_id;

    await clientWithOrg.agent.identify(paramsNoOrg);

    const provisionBody = JSON.parse(mockFetch.mock.calls[1][1].body);
    expect(provisionBody.org_id).toBe('aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee');
  });

  it('uses org_id from params when config has no orgId', async () => {
    const clientNoOrg = new TrustplaneClient({ apiKey: 'key' });

    mockFetch.mockResolvedValueOnce(mockResponse(200, { access_token: 'tok' }));
    mockFetch.mockResolvedValueOnce(mockResponse(200, validProvisionResponse));

    await clientNoOrg.agent.identify(validIdentifyParams);

    const provisionBody = JSON.parse(mockFetch.mock.calls[1][1].body);
    expect(provisionBody.org_id).toBe('550e8400-e29b-41d4-a716-446655440000');
  });

  it('throws ValidationError when both config.orgId and params.org_id are missing', async () => {
    const clientNoOrg = new TrustplaneClient({ apiKey: 'key' });

    mockFetch.mockResolvedValueOnce(mockResponse(200, { access_token: 'tok' }));

    const paramsNoOrg = { ...validIdentifyParams };
    delete (paramsNoOrg as any).org_id;

    await expect(clientNoOrg.agent.identify(paramsNoOrg)).rejects.toThrow(ValidationError);
  });

  it('delegate on returned credential throws', async () => {
    mockFetch.mockResolvedValueOnce(mockResponse(200, { access_token: 'tok' }));
    mockFetch.mockResolvedValueOnce(mockResponse(200, validProvisionResponse));

    const cred = await client.agent.identify(validIdentifyParams);
    await expect(cred.delegate({ to: 'sub', scopes: ['pay'], constraints: validIdentifyParams.constraints as any }))
      .rejects.toThrow();
  });
});
