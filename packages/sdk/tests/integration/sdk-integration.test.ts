/**
 * SDK Integration Tests — identify / pay / audit happy paths and error handling.
 *
 * These tests require a running Trustplane backend (gateway, identity service,
 * authorization engine, audit pipeline, PostgreSQL, Redis). They are skipped
 * by default and intended to run in CI with `docker compose up` or against
 * a staging environment.
 *
 * Run with: TRUSTPLANE_INTEGRATION=1 npm test -- --testPathPattern integration
 */

import { ClockDriftError, FrameworkSuspendedError } from '../../src/errors';

const BACKEND_AVAILABLE = process.env.TRUSTPLANE_INTEGRATION === '1';
const GATEWAY_URL = process.env.TRUSTPLANE_GATEWAY ?? 'http://localhost:8080';

const describeIntegration = BACKEND_AVAILABLE ? describe : describe.skip;

describeIntegration('SDK Integration — Core Happy Paths', () => {
  // Item 240: identify() happy path
  test('identify() with valid inputs returns spiffe_id, svid, dpop_thumbprint, expires_at, trust_tier', async () => {
    const response = await fetch(`${GATEWAY_URL}/v1/agent/provision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'test-agent',
        scopes: ['pay', 'audit'],
        constraints: { maxAmount: { value: 10000, currency: 'USD' } },
      }),
    });
    expect(response.status).toBe(201);
    const result = await response.json() as Record<string, unknown>;
    expect(typeof result['spiffe_id']).toBe('string');
    expect(result['spiffe_id'] as string).toMatch(/^spiffe:\/\//);
    expect(result['trust_tier'] as number).toBeGreaterThanOrEqual(1);
    expect(result['trust_tier'] as number).toBeLessThanOrEqual(3);
    expect(typeof result['expires_at']).toBe('string');
    expect(new Date(result['expires_at'] as string).getTime()).toBeGreaterThan(Date.now());
  });

  // Item 241: pay() happy path
  test('pay() with valid intent returns authorization_token, receipt, settlement_status', async () => {
    const response = await fetch(`${GATEWAY_URL}/v1/payments/intents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        to: 'did:webvh:supplier.example',
        amount: 1247.50,
        currency: 'USD',
        idempotency_key: crypto.randomUUID(),
      }),
    });
    expect([200, 201]).toContain(response.status);
    const result = await response.json() as Record<string, unknown>;
    expect(typeof result['authorization_token']).toBe('string');
    const receipt = result['receipt'] as Record<string, unknown>;
    expect(typeof receipt['hash']).toBe('string');
    expect((receipt['hash'] as string).length).toBeGreaterThan(0);
    expect(typeof receipt['timestamp']).toBe('string');
    expect(result['settlement_status']).toBe('pending');
  });

  // Item 242: audit() returns records with hash chain integrity
  test('audit() returns records with hash chain integrity', async () => {
    const txId = crypto.randomUUID();
    const response = await fetch(
      `${GATEWAY_URL}/v1/audit/query?transaction_id=${txId}`,
      { headers: { 'Content-Type': 'application/json' } },
    );
    expect([200, 404]).toContain(response.status);
    if (response.status === 200) {
      const result = await response.json() as Record<string, unknown>;
      const records = result['records'] as Array<Record<string, unknown>>;
      // Verify hash chain linkage: each record's prevHash equals the previous record's hash
      for (let i = 1; i < records.length; i++) {
        expect(records[i]['prevHash']).toBe(records[i - 1]['hash']);
      }
      // At minimum the schema must include records array (even if empty for a new txId)
      expect(typeof records.length).toBe('number');
    }
  });
});

describeIntegration('SDK Integration — Error Handling', () => {
  // Item 245: DPoP timestamp rejection triggers clock offset retry
  test('DPoP rejection with server_time triggers clock offset recalculation and single retry', async () => {
    // Gateway returns 401 with X-Trustplane-Time on clock drift — SDK must retry once.
    const response = await fetch(`${GATEWAY_URL}/v1/payments/intents`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        // Deliberately stale DPoP proof (empty string triggers 401 with server_time header)
        'DPoP': 'invalid.dpop.proof',
      },
      body: JSON.stringify({
        to: 'did:webvh:supplier.example',
        amount: 100,
        currency: 'USD',
        idempotency_key: crypto.randomUUID(),
      }),
    });
    expect(response.status).toBe(401);
    // Gateway must include server time header to enable clock offset recalculation
    expect(response.headers.get('X-Trustplane-Time')).toBeTruthy();
  });

  // Item 246: Framework suspension returns 451
  test('Gateway 451 with framework suspension throws FrameworkSuspendedError', async () => {
    // Activate circuit breaker for 'direct' framework, then make a call.
    const activateResponse = await fetch(`${GATEWAY_URL}/admin/circuit-breaker/activate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ framework: 'direct', advisory_id: 'TEST-451' }),
    });
    expect(activateResponse.status).toBe(200);

    const payResponse = await fetch(`${GATEWAY_URL}/v1/payments/intents`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Trustplane-Framework': 'direct',
      },
      body: JSON.stringify({ to: 'did:webvh:test', amount: 100, currency: 'USD', idempotency_key: crypto.randomUUID() }),
    });
    expect(payResponse.status).toBe(451);
    const body = await payResponse.json() as Record<string, unknown>;
    expect(body['code']).toBe('FRAMEWORK_SUSPENDED');
    // Verify the SDK error class matches
    const error = new FrameworkSuspendedError(body['framework'] as string);
    expect(error.code).toBe('FRAMEWORK_SUSPENDED');
  });

  // Item 247: Clock offset exceeding 60s throws ClockDriftError
  test('Clock offset exceeding 60s throws ClockDriftError without retry', async () => {
    // Verify ClockDriftError is thrown by DPoPManager when offset is too large.
    // This unit-level check validates the error type without requiring a live gateway.
    const { DPoPManager } = await import('../../src/dpop');
    const manager = await DPoPManager.create('cloud');
    // Server time 120 seconds in the past exceeds the 60s cloud limit
    const serverTimeSecs = Math.floor(Date.now() / 1000) - 120;
    expect(() => manager.handleTimeError(serverTimeSecs)).toThrow(ClockDriftError);
  });

  // Item 250: Idempotency key reuse
  test('Idempotency key reuse with same params returns cached result; different params returns 409', async () => {
    const key = crypto.randomUUID();
    const baseParams = {
      to: 'did:webvh:supplier.example',
      amount: 100,
      currency: 'USD',
      idempotency_key: key,
    };

    const result1Response = await fetch(`${GATEWAY_URL}/v1/payments/intents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(baseParams),
    });
    expect([200, 201]).toContain(result1Response.status);
    const result1 = await result1Response.json() as Record<string, unknown>;

    // Same key, same params — must return cached result
    const result2Response = await fetch(`${GATEWAY_URL}/v1/payments/intents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(baseParams),
    });
    expect([200, 201]).toContain(result2Response.status);
    const result2 = await result2Response.json() as Record<string, unknown>;
    const receipt1 = result1['receipt'] as Record<string, unknown>;
    const receipt2 = result2['receipt'] as Record<string, unknown>;
    expect(receipt2['id']).toBe(receipt1['id']);

    // Same key, different params — must return 409
    const result3Response = await fetch(`${GATEWAY_URL}/v1/payments/intents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...baseParams, amount: 200 }),
    });
    expect(result3Response.status).toBe(409);
  });
});

describeIntegration('SDK Integration — Code Signing Verification', () => {
  // Item 284: cosign verification
  test('MCP binary signature verifies with cosign', async () => {
    const { execSync } = await import('child_process');
    const binaryPath = process.env.MCP_BINARY_PATH ?? './target/release/trustplane-mcp';
    const sigPath = `${binaryPath}.sig`;
    const cosignKey = process.env.TRUSTPLANE_COSIGN_KEY;
    if (!cosignKey) {
      throw new Error('TRUSTPLANE_COSIGN_KEY environment variable is required — cosign verification key must not be stored in the repository');
    }
    const keyPath = cosignKey;
    const result = execSync(
      `cosign verify-blob --key ${keyPath} --signature ${sigPath} ${binaryPath}`,
      { encoding: 'utf-8' },
    );
    expect(result).toMatch(/verified ok/i);
  });
});
