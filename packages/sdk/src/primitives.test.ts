import {
  PrimitivesClient,
  HireResult,
  WrapResult,
  TierOptimistic,
  TierChallenged,
  TierArbitration,
  withTier,
} from './primitives';

type FetchInput = string | URL | Request;

const BASE_URL = 'https://api.trustplane.test';
const API_KEY  = 'test-key-abc123';

const HIRE_PARAMS = {
  provider: 'did:tp:provider-001',
  task: { type: 'summarise', text: 'hello world' },
  maxCost: { value: '5', currency: 'USD' },
  payFrom: 'balance' as const,
  verification: 'auto' as const,
  idempotencyKey: 'idem-test-12345678',
};

const HIRE_RESPONSE = {
  contract_id:        'contract-uuid-0001',
  escrow_id:          'escrow-uuid-0001',
  fee_estimate_cents: 250,
  route_complexity:   'low',
  status:             'active',
};

const REGISTRY_WITH_REQUIRED: object = {
  did:           'did:tp:provider-001',
  registry_tier: 'verified',
  trust_score:   0.9,
  control_plane: {
    type:        'router-core',
    url:         'https://router.example.com',
    enforcement: 'required',
    healthy:     true,
  },
};

const REGISTRY_WITH_PREFERRED: object = {
  did:           'did:tp:provider-001',
  registry_tier: 'verified',
  trust_score:   0.9,
  control_plane: {
    type:        'router-core',
    url:         'https://router.example.com',
    enforcement: 'preferred',
    healthy:     true,
  },
};

const REGISTRY_NO_CP: object = {
  did:           'did:tp:provider-001',
  registry_tier: 'basic',
  trust_score:   0.5,
  control_plane: null,
};

function makeJsonResponse(body: object, status = 200): Response {
  return {
    ok:     status >= 200 && status < 300,
    status,
    json:   () => Promise.resolve(body),
    text:   () => Promise.resolve(JSON.stringify(body)),
    headers: new Headers(),
  } as unknown as Response;
}

function makeErrorResponse(status: number): Response {
  return {
    ok:     false,
    status,
    json:   () => Promise.resolve({ error: 'server error' }),
    text:   () => Promise.resolve('error'),
    headers: new Headers(),
  } as unknown as Response;
}

describe('PrimitivesClient.hire — Ed25519 signing', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
  });

  it('attaches X-TrustPlane-Signature when signingKey is provided', async () => {
    const fakeSignature = new Uint8Array(64).fill(0xab);
    const fakeSigB64 = btoa(String.fromCharCode(...fakeSignature));
    const mockSign = jest.fn().mockResolvedValue(fakeSignature.buffer);
    Object.defineProperty(globalThis, 'crypto', {
      value: { subtle: { sign: mockSign, digest: jest.fn().mockResolvedValue(new ArrayBuffer(32)), importKey: jest.fn().mockResolvedValue({ type: 'private' }) } },
      writable: true, configurable: true,
    });
    const signingKey = new Uint8Array(32).fill(0x01);
    const client = new PrimitivesClient({ baseUrl: BASE_URL, apiKey: API_KEY, signingKey });
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation(async (input: FetchInput) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/v1/registry/did/')) return makeJsonResponse(REGISTRY_WITH_REQUIRED);
      if (url.includes('router.example.com')) return makeJsonResponse(HIRE_RESPONSE);
      throw new Error(`Unexpected fetch to: ${url}`);
    });
    await client.hire(HIRE_PARAMS);
    const routerCall = fetchSpy.mock.calls.find(([i]) => (typeof i === 'string' ? i : i.toString()).includes('router.example.com'));
    expect(routerCall).toBeDefined();
    const headers = (routerCall![1] as RequestInit).headers as Record<string, string>;
    expect(headers['X-TrustPlane-Signature']).toBe(fakeSigB64);
    expect(mockSign).toHaveBeenCalled();
  });

  it('omits X-TrustPlane-Signature when no signingKey configured', async () => {
    const client = new PrimitivesClient({ baseUrl: BASE_URL, apiKey: API_KEY });
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation(async (input: FetchInput) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/v1/registry/did/')) return makeJsonResponse(REGISTRY_WITH_REQUIRED);
      if (url.includes('router.example.com')) return makeJsonResponse(HIRE_RESPONSE);
      throw new Error(`Unexpected fetch to: ${url}`);
    });
    await client.hire(HIRE_PARAMS);
    const routerCall = fetchSpy.mock.calls.find(([i]) => (typeof i === 'string' ? i : i.toString()).includes('router.example.com'));
    expect(routerCall).toBeDefined();
    const headers = (routerCall![1] as RequestInit).headers as Record<string, string>;
    expect(headers['X-TrustPlane-Signature']).toBeUndefined();
  });
});

describe('PrimitivesClient.hire — control plane routing', () => {
  let client: PrimitivesClient;

  beforeEach(() => {
    client = new PrimitivesClient({ baseUrl: BASE_URL, apiKey: API_KEY });
    jest.restoreAllMocks();
  });

  it('routes required enforcement through Router-Core URL', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation(
      async (input: FetchInput) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url.includes('/v1/registry/did/')) {
          return makeJsonResponse(REGISTRY_WITH_REQUIRED);
        }
        if (url.includes('router.example.com')) {
          return makeJsonResponse(HIRE_RESPONSE);
        }
        throw new Error(`Unexpected fetch to: ${url}`);
      },
    );

    const result: HireResult = await client.hire(HIRE_PARAMS);

    expect(result.contractId).toBe('contract-uuid-0001');
    expect(result.status).toBe('active');

    // Verify that Router-Core was called
    const routerCalls = fetchSpy.mock.calls.filter(([input]) => {
      const url = typeof input === 'string' ? input : (input as URL).toString();
      return url.includes('router.example.com');
    });
    expect(routerCalls.length).toBe(1);

    // Verify that direct /v1/hire was NOT called (only gateway base URL counts as "direct")
    const directCalls = fetchSpy.mock.calls.filter(([input]) => {
      const url = typeof input === 'string' ? input : (input as URL).toString();
      return url.startsWith(BASE_URL) && url.includes('/v1/hire');
    });
    expect(directCalls.length).toBe(0);
  });

  it('falls back to direct when preferred Router-Core throws', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation(
      async (input: FetchInput) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url.includes('/v1/registry/did/')) {
          return makeJsonResponse(REGISTRY_WITH_PREFERRED);
        }
        if (url.includes('router.example.com')) {
          return makeErrorResponse(503);
        }
        if (url.startsWith(BASE_URL) && url.includes('/v1/hire')) {
          return makeJsonResponse(HIRE_RESPONSE);
        }
        throw new Error(`Unexpected fetch to: ${url}`);
      },
    );

    const result: HireResult = await client.hire(HIRE_PARAMS);

    expect(result.contractId).toBe('contract-uuid-0001');

    // Router-Core was attempted
    const routerCalls = fetchSpy.mock.calls.filter(([input]) => {
      const url = typeof input === 'string' ? input : (input as URL).toString();
      return url.includes('router.example.com');
    });
    expect(routerCalls.length).toBe(1);

    // Direct hire was called as fallback (gateway base URL)
    const directCalls = fetchSpy.mock.calls.filter(([input]) => {
      const url = typeof input === 'string' ? input : (input as URL).toString();
      return url.startsWith(BASE_URL) && url.includes('/v1/hire');
    });
    expect(directCalls.length).toBe(1);
  });

  it('uses direct path when control_plane is null', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation(
      async (input: FetchInput) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url.includes('/v1/registry/did/')) {
          return makeJsonResponse(REGISTRY_NO_CP);
        }
        if (url.startsWith(BASE_URL) && url.includes('/v1/hire')) {
          return makeJsonResponse(HIRE_RESPONSE);
        }
        throw new Error(`Unexpected fetch to: ${url}`);
      },
    );

    const result: HireResult = await client.hire(HIRE_PARAMS);

    expect(result.contractId).toBe('contract-uuid-0001');

    // No Router-Core calls
    const routerCalls = fetchSpy.mock.calls.filter(([input]) => {
      const url = typeof input === 'string' ? input : (input as URL).toString();
      return url.includes('router.example.com');
    });
    expect(routerCalls.length).toBe(0);

    // Direct hire was called (gateway base URL)
    const directCalls = fetchSpy.mock.calls.filter(([input]) => {
      const url = typeof input === 'string' ? input : (input as URL).toString();
      return url.startsWith(BASE_URL) && url.includes('/v1/hire');
    });
    expect(directCalls.length).toBe(1);
  });

  it('sends X-TrustPlane headers to Router-Core', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation(
      async (input: FetchInput) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url.includes('/v1/registry/did/')) return makeJsonResponse(REGISTRY_WITH_REQUIRED);
        if (url.includes('router.example.com')) return makeJsonResponse(HIRE_RESPONSE);
        throw new Error(`Unexpected fetch to: ${url}`);
      },
    );

    await client.hire(HIRE_PARAMS);

    const routerCall = fetchSpy.mock.calls.find(([input]) => {
      const url = typeof input === 'string' ? input : (input as URL).toString();
      return url.includes('router.example.com');
    });
    expect(routerCall).toBeDefined();

    const headers = (routerCall![1] as RequestInit).headers as Record<string, string>;
    // X-TrustPlane-DID is the caller's DID (from config.agentDid), not the provider DID
    expect(headers['X-TrustPlane-DID']).toBeDefined();
    expect(headers['X-TrustPlane-Timestamp']).toBeDefined();
    expect(headers['X-TrustPlane-Contract-ID']).toBe('pre-contract');
  });
});

// ---------------------------------------------------------------------------
// wrap() — POST /v1/wrap
// ---------------------------------------------------------------------------
describe('PrimitivesClient.wrap', () => {
  let client: PrimitivesClient;

  beforeEach(() => {
    client = new PrimitivesClient({ baseUrl: BASE_URL, apiKey: API_KEY });
    jest.restoreAllMocks();
  });

  const WRAP_RESPONSE = {
    wrap_id: 'wrap-uuid-001',
    status: 'captured',
    rail: 'x402',
    reputation_recorded: true,
  };

  it('posts to /v1/wrap and maps snake_case to camelCase', async () => {
    // reputation_recorded=false verifies the camelCase mapping (not just truthy passthrough)
    const wrapResponseFalseRep = { ...WRAP_RESPONSE, reputation_recorded: false };
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(makeJsonResponse(wrapResponseFalseRep));

    const result: WrapResult = await client.wrap({
      rail: 'x402',
      endpoint: 'https://vendor.example.com/api',
      payment: { amount: '1.50', currency: 'USD' },
      method: 'POST',
    });

    expect(result.wrapId).toBe('wrap-uuid-001');
    expect(result.status).toBe('captured');
    expect(result.rail).toBe('x402');
    expect(result.reputationRecorded).toBe(false);  // mapped from reputation_recorded

    const [[url, init]] = fetchSpy.mock.calls;
    expect(typeof url === 'string' ? url : url.toString()).toContain('/v1/wrap');
    const sent = JSON.parse((init as RequestInit).body as string);
    expect(sent.amount_cents).toBe(150);
    expect(sent.rail).toBe('x402');
  });

  it('includes optional body and headers in the request', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(makeJsonResponse(WRAP_RESPONSE));

    await client.wrap({
      rail: 'stripe',
      endpoint: 'https://vendor.example.com/api',
      payment: { amount: '5.00', currency: 'USD' },
      body: { items: [{ id: 1 }] },
      headers: { 'X-Custom': 'value' },
    });

    const [[, init]] = (globalThis.fetch as jest.Mock).mock.calls;
    const sent = JSON.parse((init as RequestInit).body as string);
    expect(sent.body).toEqual({ items: [{ id: 1 }] });
    expect(sent.headers).toEqual({ 'X-Custom': 'value' });
  });

  it('throws on invalid rail value', async () => {
    const badParams = { rail: 'invalid-rail', endpoint: 'https://x.com', payment: { amount: '1', currency: 'USD' } };
    await expect(client.wrap(badParams as Parameters<typeof client.wrap>[0])).rejects.toThrow();
  });
});

// ---------------------------------------------------------------------------
// fetch() — POST /v1/fetch
// ---------------------------------------------------------------------------
describe('PrimitivesClient.fetch', () => {
  let client: PrimitivesClient;

  beforeEach(() => {
    client = new PrimitivesClient({ baseUrl: BASE_URL, apiKey: API_KEY });
    jest.restoreAllMocks();
  });

  const FETCH_RESPONSE = { fetch_id: 'fetch-uuid-001', status: 'paid' };

  it('posts to /v1/fetch and returns fetchId + status', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(makeJsonResponse(FETCH_RESPONSE));

    const result = await client.fetch('https://paywalled.example.com/data');

    expect(result.fetchId).toBe('fetch-uuid-001');
    expect(result.status).toBe('paid');

    const [[url, init]] = fetchSpy.mock.calls;
    expect(typeof url === 'string' ? url : url.toString()).toContain('/v1/fetch');
    const sent = JSON.parse((init as RequestInit).body as string);
    expect(sent.url).toBe('https://paywalled.example.com/data');
  });

  it('includes maxPaymentCents when provided', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(makeJsonResponse(FETCH_RESPONSE));

    await client.fetch('https://paywalled.example.com/data', { maxPaymentCents: 500 });

    const [[, init]] = (globalThis.fetch as jest.Mock).mock.calls;
    const sent = JSON.parse((init as RequestInit).body as string);
    expect(sent.max_payment_cents).toBe(500);
  });

  it('omits maxPaymentCents when not provided', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(makeJsonResponse(FETCH_RESPONSE));

    await client.fetch('https://paywalled.example.com/data');

    const [[, init]] = (globalThis.fetch as jest.Mock).mock.calls;
    const sent = JSON.parse((init as RequestInit).body as string);
    expect(sent.max_payment_cents).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// withTier() — VerifyOption functional option
// ---------------------------------------------------------------------------
describe('withTier + verifyOutput', () => {
  let client: PrimitivesClient;

  beforeEach(() => {
    client = new PrimitivesClient({ baseUrl: BASE_URL, apiKey: API_KEY });
    jest.restoreAllMocks();
  });

  const VERIFY_RESPONSE = {
    contract_id: 'contract-uuid-0001',
    tier: 'challenged',
    passed: true,
    checks: [{ name: 'output_hash', passed: true }],
  };

  it('exports tier constants', () => {
    expect(TierOptimistic).toBe('optimistic');
    expect(TierChallenged).toBe('challenged');
    expect(TierArbitration).toBe('arbitration');
  });

  it('passes tier to verify-output endpoint', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(makeJsonResponse(VERIFY_RESPONSE));

    await client.verifyOutput('contract-uuid-0001', { result: 'ok' }, withTier(TierChallenged));

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [, init] = fetchSpy.mock.calls[0];
    const sent = JSON.parse((init as RequestInit).body as string);
    expect(sent.tier).toBe('challenged');
  });

  it('defaults to optimistic tier when no withTier option provided', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      makeJsonResponse({ ...VERIFY_RESPONSE, tier: 'optimistic' }),
    );

    await client.verifyOutput('contract-uuid-0001', { result: 'ok' });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [, init] = fetchSpy.mock.calls[0];
    const sent = JSON.parse((init as RequestInit).body as string);
    expect(sent.tier).toBe('optimistic');
  });

  it('rejects with validation error for invalid tier without making HTTP call', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch');

    await expect(
      client.verifyOutput('contract-uuid-0001', { result: 'ok' }, withTier('bogus-tier')),
    ).rejects.toThrow('invalid verification tier: "bogus-tier"');

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('last withTier wins when multiple options are passed', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      makeJsonResponse({ ...VERIFY_RESPONSE, tier: 'arbitration' }),
    );

    await client.verifyOutput(
      'contract-uuid-0001',
      { result: 'ok' },
      withTier(TierChallenged),
      withTier(TierArbitration),
    );

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [, init] = fetchSpy.mock.calls[0];
    const sent = JSON.parse((init as RequestInit).body as string);
    expect(sent.tier).toBe('arbitration');
  });
});
