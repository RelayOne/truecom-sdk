import { PaymentClient } from '../src/pay';
import { AuthError, PolicyDeniedError, HitlRequiredError, ServerError } from '../src/errors';
import type { AgentCredential } from '../src/identity';

// ---------------------------------------------------------------------------
// Mock fetch
// ---------------------------------------------------------------------------
const mockFetch = jest.fn();
global.fetch = mockFetch as any;

// ---------------------------------------------------------------------------
// Mock credential and DPoP
// ---------------------------------------------------------------------------
const mockDpop = {
  generateProof: jest.fn().mockResolvedValue('mock-dpop-proof'),
  handleNonceHeader: jest.fn(),
};

const mockCredential: AgentCredential = {
  spiffeId: 'spiffe://example.com/agent/test',
  accessToken: 'test-access-token',
  dpopManager: mockDpop as any,
  delegationChain: { rootId: 'root-1', depth: 1 },
  tier: 2,
  expiresAt: new Date('2025-12-31T23:59:59Z'),
  delegate: jest.fn(),
};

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

const validIntent = {
  to: 'did:web:vendor.example.com',
  amount: 100,
  currency: 'USD' as const,
  idempotency_key: '550e8400-e29b-41d4-a716-446655440000',
  reference: { type: 'PURCHASE_ORDER' as const, value: 'PO-123' },
};

const validPaymentResponse = {
  authorization_token: 'auth-jwt-token',
  receipt: {
    receipt_id: 'rcpt-001',
    intent_id: 'int-001',
    authorization_token_hash: 'sha256:abc',
    amount: '100',
    currency: 'USD',
    vendor_did: 'did:web:vendor.example.com',
    agent_id: 'spiffe://example.com/agent/test',
    timestamp: '2025-01-01T00:00:00Z',
    promise_of_batch_inclusion: true,
    signature: 'sig-base64',
  },
  settlement_status: 'pending',
  estimated_settlement: '2025-01-02T00:00:00Z',
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------
describe('PaymentClient', () => {
  let client: PaymentClient;

  beforeEach(() => {
    mockFetch.mockReset();
    mockDpop.generateProof.mockClear();
    mockDpop.handleNonceHeader.mockClear();
    client = new PaymentClient('https://api.trustplane.io');
  });

  describe('constructor', () => {
    it('stores baseUrl', () => {
      const c = new PaymentClient('https://custom.api.com');
      // Verified via successful request URL below
      expect(c).toBeDefined();
    });
  });

  describe('pay()', () => {
    it('returns AuthorizationResult on success', async () => {
      mockFetch.mockResolvedValueOnce(mockResponse(200, validPaymentResponse));

      const result = await client.pay(mockCredential, validIntent);

      expect(result.authorizationToken).toBe('auth-jwt-token');
      expect(result.receipt.receipt_id).toBe('rcpt-001');
      expect(result.settlementStatus).toBe('pending');
      expect(result.estimatedSettlement).toBe('2025-01-02T00:00:00Z');
    });

    it('sends correct request URL, headers, and body', async () => {
      mockFetch.mockResolvedValueOnce(mockResponse(200, validPaymentResponse));

      await client.pay(mockCredential, validIntent);

      expect(mockFetch).toHaveBeenCalledTimes(1);
      const [url, opts] = mockFetch.mock.calls[0];
      expect(url).toBe('https://api.trustplane.io/v1/payments/intents');
      expect(opts.method).toBe('POST');
      expect(opts.headers['Authorization']).toBe('DPoP test-access-token');
      expect(opts.headers['DPoP']).toBe('mock-dpop-proof');
      expect(opts.headers['Content-Type']).toBe('application/json');

      const body = JSON.parse(opts.body);
      expect(body.to).toBe('did:web:vendor.example.com');
      expect(body.amount).toBe('100');
      expect(body.currency).toBe('USD');
      expect(body.reference_type).toBe('PURCHASE_ORDER');
      expect(body.reference_value).toBe('PO-123');
    });

    it('throws AuthError on 401', async () => {
      mockFetch.mockResolvedValueOnce(mockResponse(401, {}));

      await expect(client.pay(mockCredential, validIntent)).rejects.toThrow(AuthError);
    });

    it('throws PolicyDeniedError on 403', async () => {
      mockFetch.mockResolvedValueOnce(mockResponse(403, {}));

      await expect(client.pay(mockCredential, validIntent)).rejects.toThrow(PolicyDeniedError);
    });

    it('throws HitlRequiredError on 422 with escalation_id', async () => {
      mockFetch.mockResolvedValueOnce(mockResponse(422, { escalation_id: 'esc-abc' }));

      try {
        await client.pay(mockCredential, validIntent);
        fail('should have thrown');
      } catch (err: any) {
        expect(err).toBeInstanceOf(HitlRequiredError);
        expect(err.escalationId).toBe('esc-abc');
      }
    });

    it('throws HitlRequiredError with "unknown" when 422 body has no escalation_id', async () => {
      mockFetch.mockResolvedValueOnce(mockResponse(422, {}));

      try {
        await client.pay(mockCredential, validIntent);
        fail('should have thrown');
      } catch (err: any) {
        expect(err).toBeInstanceOf(HitlRequiredError);
        expect(err.escalationId).toBe('unknown');
      }
    });

    it('throws ServerError on invalid response (missing authorization_token)', async () => {
      mockFetch.mockResolvedValueOnce(mockResponse(200, { no_token: true }));

      await expect(client.pay(mockCredential, validIntent)).rejects.toThrow(ServerError);
    });

    it('throws ServerError on invalid response (missing receipt)', async () => {
      mockFetch.mockResolvedValueOnce(
        mockResponse(200, { authorization_token: 'tok' }),
      );

      await expect(client.pay(mockCredential, validIntent)).rejects.toThrow(ServerError);
    });

    it('throws ServerError on invalid response (receipt missing receipt_id)', async () => {
      mockFetch.mockResolvedValueOnce(
        mockResponse(200, { authorization_token: 'tok', receipt: { no_id: true } }),
      );

      await expect(client.pay(mockCredential, validIntent)).rejects.toThrow(ServerError);
    });

    it('throws ServerError on 500', async () => {
      mockFetch.mockResolvedValueOnce(mockResponse(500, {}));

      await expect(client.pay(mockCredential, validIntent)).rejects.toThrow(ServerError);
    });

    it('throws ServerError on non-object response', async () => {
      mockFetch.mockResolvedValueOnce(mockResponse(200, null));

      await expect(client.pay(mockCredential, validIntent)).rejects.toThrow(ServerError);
    });

    it('handles DPoP nonce from response headers', async () => {
      mockFetch.mockResolvedValueOnce(
        mockResponse(200, validPaymentResponse, { 'dpop-nonce': 'nonce-xyz' }),
      );

      await client.pay(mockCredential, validIntent);

      expect(mockDpop.handleNonceHeader).toHaveBeenCalledWith(
        'nonce-xyz',
        'https://api.trustplane.io/v1/payments/intents',
      );
    });

    it('does not call handleNonceHeader when no nonce in response', async () => {
      mockFetch.mockResolvedValueOnce(mockResponse(200, validPaymentResponse));

      await client.pay(mockCredential, validIntent);

      expect(mockDpop.handleNonceHeader).not.toHaveBeenCalled();
    });

    it('calls DPoP generateProof with correct args', async () => {
      mockFetch.mockResolvedValueOnce(mockResponse(200, validPaymentResponse));

      await client.pay(mockCredential, validIntent);

      expect(mockDpop.generateProof).toHaveBeenCalledWith(
        'POST',
        'https://api.trustplane.io/v1/payments/intents',
        'test-access-token',
      );
    });
  });
});
