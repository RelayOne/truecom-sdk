import { AuditClient } from '../src/audit';
import { TrustplaneError, ServerError } from '../src/errors';
import type { AgentCredential } from '../src/identity';
import type { DPoPManager } from '../src/dpop';

// ---------------------------------------------------------------------------
// Mock fetch
// ---------------------------------------------------------------------------
const mockFetch = jest.fn();
global.fetch = mockFetch as unknown as typeof fetch;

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
  dpopManager: mockDpop as unknown as DPoPManager,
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
  merkle_proof: null,
  verification_url: null,
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------
describe('AuditClient', () => {
  let client: AuditClient;

  beforeEach(() => {
    mockFetch.mockReset();
    mockDpop.generateProof.mockClear();
    mockDpop.handleNonceHeader.mockClear();
    client = new AuditClient('https://api.trustplane.io');
  });

  describe('constructor', () => {
    it('creates client with baseUrl', () => {
      const c = new AuditClient('https://custom.api.com');
      expect(c).toBeDefined();
    });
  });

  describe('query()', () => {
    it('returns AuditResult on success', async () => {
      mockFetch.mockResolvedValueOnce(mockResponse(200, validAuditResponse));

      const result = await client.query({
        transaction_id: '550e8400-e29b-41d4-a716-446655440000',
      });

      expect(result.totalCount).toBe(1);
      expect(result.chainValid).toBeTruthy();
      expect(result.records).toHaveLength(1);
      expect(result.merkleProof).toBeNull();
      expect(result.verificationUrl).toBeNull();
    });

    it('maps response fields correctly', async () => {
      mockFetch.mockResolvedValueOnce(mockResponse(200, validAuditResponse));

      const result = await client.query({
        transaction_id: '550e8400-e29b-41d4-a716-446655440000',
      });

      const record = result.records[0];
      expect(record.id).toBe('550e8400-e29b-41d4-a716-446655440000');
      expect(record.hash).toBe('sha256:abc');
      expect(record.prevHash).toBe('sha256:000');
      expect(record.timestamp).toBe('2025-01-01T00:00:00Z');
      expect(record.delegationChain).toEqual(['spiffe://example.com/root']);
      expect(record.transaction).toEqual({ amount: 100, currency: 'USD' });
      expect(record.contributions[0].agentSpiffeId).toBe('spiffe://example.com/agent/test');
      expect(record.contributions[0].type).toBe('payment');
    });

    it('builds URL params correctly with transaction_id', async () => {
      mockFetch.mockResolvedValueOnce(mockResponse(200, validAuditResponse));

      await client.query({
        transaction_id: '550e8400-e29b-41d4-a716-446655440000',
      });

      const url = mockFetch.mock.calls[0][0];
      expect(url).toContain('transaction_id=550e8400-e29b-41d4-a716-446655440000');
    });

    it('builds URL params correctly with context_id', async () => {
      mockFetch.mockResolvedValueOnce(mockResponse(200, validAuditResponse));

      await client.query({
        context_id: '660e8400-e29b-41d4-a716-446655440000',
      });

      const url = mockFetch.mock.calls[0][0];
      expect(url).toContain('context_id=660e8400-e29b-41d4-a716-446655440000');
    });

    it('builds URL params correctly with time range', async () => {
      mockFetch.mockResolvedValueOnce(mockResponse(200, validAuditResponse));

      await client.query({
        from: '2025-01-01T00:00:00Z',
        to: '2025-01-02T00:00:00Z',
      });

      const url = mockFetch.mock.calls[0][0];
      expect(url).toContain('from=');
      expect(url).toContain('to=');
    });

    it('throws TrustplaneError on error response', async () => {
      mockFetch.mockResolvedValueOnce(mockResponse(500, {}));

      await expect(
        client.query({ transaction_id: '550e8400-e29b-41d4-a716-446655440000' }),
      ).rejects.toThrow(TrustplaneError);
    });

    it('throws ServerError on invalid response schema', async () => {
      mockFetch.mockResolvedValueOnce(mockResponse(200, { invalid: true }));

      await expect(
        client.query({ transaction_id: '550e8400-e29b-41d4-a716-446655440000' }),
      ).rejects.toThrow(ServerError);
    });

    it('sends Authorization and DPoP headers when credential is provided', async () => {
      mockFetch.mockResolvedValueOnce(mockResponse(200, validAuditResponse));

      await client.query(
        { transaction_id: '550e8400-e29b-41d4-a716-446655440000' },
        mockCredential,
      );

      const [, opts] = mockFetch.mock.calls[0];
      expect(opts.headers['Authorization']).toBe('DPoP test-access-token');
      expect(opts.headers['DPoP']).toBe('mock-dpop-proof');
    });

    it('does not send Authorization headers when no credential', async () => {
      mockFetch.mockResolvedValueOnce(mockResponse(200, validAuditResponse));

      await client.query({ transaction_id: '550e8400-e29b-41d4-a716-446655440000' });

      const [, opts] = mockFetch.mock.calls[0];
      expect(opts.headers['Authorization']).toBeUndefined();
      expect(opts.headers['DPoP']).toBeUndefined();
    });

    it('uses GET method', async () => {
      mockFetch.mockResolvedValueOnce(mockResponse(200, validAuditResponse));

      await client.query({ transaction_id: '550e8400-e29b-41d4-a716-446655440000' });

      expect(mockFetch.mock.calls[0][1].method).toBe('GET');
    });

    it('returns merkle proof when present', async () => {
      const responseWithProof = {
        ...validAuditResponse,
        merkle_proof: { root: 'sha256:rootval', path: [{ hash: 'h1', isLeft: true }] },
        verification_url: 'https://verify.trustplane.io/abc',
      };
      mockFetch.mockResolvedValueOnce(mockResponse(200, responseWithProof));

      const result = await client.query({
        transaction_id: '550e8400-e29b-41d4-a716-446655440000',
      });

      expect(result.merkleProof).toEqual({
        root: 'sha256:rootval',
        path: [{ hash: 'h1', isLeft: true }],
      });
      expect(result.verificationUrl).toBe('https://verify.trustplane.io/abc');
    });
  });

  describe('verifyReceipt()', () => {
    it('throws when receiptId is empty', async () => {
      await expect(client.verifyReceipt('')).rejects.toThrow(TrustplaneError);
    });

    it('returns true when verified', async () => {
      mockFetch.mockResolvedValueOnce(mockResponse(200, { verified: true }));

      const result = await client.verifyReceipt('receipt-123');
      expect(result).toBeTruthy();
    });

    it('returns false when not verified', async () => {
      mockFetch.mockResolvedValueOnce(mockResponse(200, { verified: false }));

      const result = await client.verifyReceipt('receipt-456');
      expect(result).toBe(false);
    });

    it('calls correct URL', async () => {
      mockFetch.mockResolvedValueOnce(mockResponse(200, { verified: true }));

      await client.verifyReceipt('receipt-789');

      expect(mockFetch.mock.calls[0][0]).toBe(
        'https://api.trustplane.io/v1/audit/receipt/receipt-789',
      );
    });

    it('URL-encodes receiptId', async () => {
      mockFetch.mockResolvedValueOnce(mockResponse(200, { verified: true }));

      await client.verifyReceipt('receipt/with/slashes');

      expect(mockFetch.mock.calls[0][0]).toBe(
        'https://api.trustplane.io/v1/audit/receipt/receipt%2Fwith%2Fslashes',
      );
    });

    it('throws TrustplaneError on non-ok response', async () => {
      mockFetch.mockResolvedValueOnce(mockResponse(500, {}));

      await expect(client.verifyReceipt('receipt-123')).rejects.toThrow(TrustplaneError);
    });

    it('sends Authorization headers when credential is provided', async () => {
      mockFetch.mockResolvedValueOnce(mockResponse(200, { verified: true }));

      await client.verifyReceipt('receipt-123', mockCredential);

      const [, opts] = mockFetch.mock.calls[0];
      expect(opts.headers['Authorization']).toBe('DPoP test-access-token');
      expect(opts.headers['DPoP']).toBe('mock-dpop-proof');
    });
  });
});
