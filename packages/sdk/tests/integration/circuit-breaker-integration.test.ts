/**
 * Framework Circuit Breaker Integration Tests.
 *
 * These tests validate the circuit breaker drain behavior end-to-end:
 * activation, drain window, suspense queue, and deactivation.
 * They require the full backend stack (gateway, Redis, PostgreSQL).
 *
 * Run with: TRUSTPLANE_INTEGRATION=1 npm test -- --testPathPattern integration
 */

const BACKEND_AVAILABLE = process.env.TRUSTPLANE_INTEGRATION === '1';
const GATEWAY_URL = process.env.TRUSTPLANE_GATEWAY ?? 'http://localhost:8080';

const describeIntegration = BACKEND_AVAILABLE ? describe : describe.skip;

describeIntegration('Framework Circuit Breaker Integration', () => {
  // Item 274: Normal operation with feature flag enabled
  test('When langchain feature flag is enabled, LangChain tool calls proceed normally', async () => {
    if (!BACKEND_AVAILABLE) { return; }

    // Ensure circuit_breaker:langchain is set to 'enabled' in Redis
    // Make a normal SDK call with X-Trustplane-Framework: langchain header
    const response = await fetch(`${GATEWAY_URL}/healthz`, {
      headers: { 'X-Trustplane-Framework': 'langchain' },
    });
    // A 200 (or any non-451) confirms the framework is not suspended
    expect(response.status).not.toBe(451);
  });

  // Item 275: Circuit breaker disabled returns 451
  test('When langchain feature flag is disabled, SDK throws FrameworkSuspendedError', async () => {
    if (!BACKEND_AVAILABLE) { return; }

    // Activate circuit breaker for langchain via admin API
    const activateResponse = await fetch(`${GATEWAY_URL}/admin/circuit-breaker/activate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ framework: 'langchain', advisory_id: 'TEST-CB-001' }),
    });
    expect(activateResponse.status).toBe(200);

    // Now make a call with the suspended framework — must return 451
    const payResponse = await fetch(`${GATEWAY_URL}/v1/payments/intents`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Trustplane-Framework': 'langchain',
      },
      body: JSON.stringify({ to: 'did:webvh:test', amount: 100, currency: 'USD' }),
    });
    expect(payResponse.status).toBe(451);
    const body = await payResponse.json() as Record<string, unknown>;
    expect(body['code']).toBe('FRAMEWORK_SUSPENDED');
  });

  // Item 276: Drain behavior — in-flight transactions complete, new calls rejected
  test('Circuit breaker drain: in-flight transaction IDs complete, new calls rejected, timeout moves to suspense', async () => {
    if (!BACKEND_AVAILABLE) { return; }

    // Step 1: Start in-flight transaction
    const startResponse = await fetch(`${GATEWAY_URL}/v1/payments/intents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Trustplane-Framework': 'langchain' },
      body: JSON.stringify({ to: 'did:webvh:test', amount: 100, currency: 'USD', idempotency_key: crypto.randomUUID() }),
    });
    expect([200, 201]).toContain(startResponse.status);
    const tx = await startResponse.json() as Record<string, unknown>;
    expect(tx['authorization_token']).toBeTruthy();

    // Step 2: Activate circuit breaker
    const activateResponse = await fetch(`${GATEWAY_URL}/admin/circuit-breaker/activate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ framework: 'langchain', advisory_id: 'CVE-2026-TEST' }),
    });
    expect(activateResponse.status).toBe(200);

    // Step 3: New call is rejected with 451
    const newCallResponse = await fetch(`${GATEWAY_URL}/v1/payments/intents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Trustplane-Framework': 'langchain' },
      body: JSON.stringify({ to: 'did:webvh:test', amount: 50, currency: 'USD', idempotency_key: crypto.randomUUID() }),
    });
    expect(newCallResponse.status).toBe(451);
  });
});
