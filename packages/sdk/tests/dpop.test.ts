import { DPoPManager } from '../src/dpop';
import testVectors from '../../../data/test-vectors/dpop-test-vectors.json';

describe('DPoP — URI canonicalization against shared test vectors', () => {
  let dpop: DPoPManager;

  beforeAll(async () => {
    dpop = await DPoPManager.create('cloud');
  });

  for (const vec of testVectors.uri_canonicalization) {
    it(`canonicalizes "${vec.input}" — ${vec.notes}`, () => {
      const result = dpop.canonicalizeUri(vec.input);
      expect(result).toBe(vec.expected);
    });
  }
});

describe('DPoP — edge-case URIs from test vectors', () => {
  let dpop: DPoPManager;

  beforeAll(async () => {
    dpop = await DPoPManager.create('cloud');
  });

  for (const vec of testVectors.edge_cases) {
    if (vec.expected_error) {
      it(`rejects invalid input "${vec.input}" — ${vec.notes}`, () => {
        expect(() => dpop.canonicalizeUri(vec.input)).toThrow();
      });
    } else {
      it(`handles edge case "${vec.input}" — ${vec.notes}`, () => {
        const result = dpop.canonicalizeUri(vec.input);
        expect(result).toBe(vec.expected);
      });
    }
  }
});

describe('DPoP — proof generation claims match test vectors', () => {
  for (const vec of testVectors.proof_generation) {
    it(`${vec.description}`, async () => {
      const dpop = await DPoPManager.fromJwk(vec.key as any, 'cloud');

      // Generate a proof — we cannot verify the exact JWT (signatures depend on
      // randomness) but we can decode the payload and verify the claims structure.
      const proof = await dpop.generateProof(vec.method, vec.uri, vec.access_token);

      // Decode JWT payload (middle segment)
      const [, payloadB64] = proof.split('.');
      const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString());

      expect(payload.htm).toBe(vec.expected_claims.htm);
      expect(payload.htu).toBe(vec.expected_claims.htu);
      // ath should be a base64url-encoded SHA-256 hash (43 chars, no padding)
      expect(payload.ath).toMatch(/^[A-Za-z0-9_-]{43}$/);
      // jti should be a valid UUID
      expect(payload.jti).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
      );
    });
  }
});

describe('DPoP — jti uniqueness', () => {
  it('generates unique jti for 1000 sequential proofs', async () => {
    const dpop = await DPoPManager.create('cloud');
    const jtis = new Set<string>();

    for (let i = 0; i < 1000; i++) {
      const proof = await dpop.generateProof('POST', 'https://api.trustplane.io/v1/pay', 'tok');
      const [, payloadB64] = proof.split('.');
      const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString());
      jtis.add(payload.jti);
    }

    expect(jtis.size).toBe(1000);
  }, 30_000);
});

describe('DPoP — URI canonicalization equivalence', () => {
  it('produces identical output for port-variant URIs', async () => {
    const dpop = await DPoPManager.create('cloud');
    const a = dpop.canonicalizeUri('https://API.trustplane.io:443/v1/payments/intents');
    const b = dpop.canonicalizeUri('https://api.trustplane.io/v1/payments/intents');
    expect(a).toBe(b);
  });
});
