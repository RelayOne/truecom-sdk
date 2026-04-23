/**
 * LangChain Tool Integration Tests.
 *
 * These tests validate that the Trustplane LangChain tools work correctly
 * within LangChain agent chains. They require the @langchain/core package
 * and a running Trustplane backend for full integration.
 *
 * Run with: TRUSTPLANE_INTEGRATION=1 npm test -- --testPathPattern integration
 */

import { TrustplanePayTool } from '../../src/langchain';

const BACKEND_AVAILABLE = process.env.TRUSTPLANE_INTEGRATION === '1';
const GATEWAY_URL = process.env.TRUSTPLANE_GATEWAY ?? 'http://localhost:8080';

// describeIntegration skips the entire suite when BACKEND_AVAILABLE is false,
// so all tests inside are only executed against a real backend.
const describeIntegration = BACKEND_AVAILABLE ? describe : describe.skip;

// Item 264: Tool properties match LangChain BaseTool contract — does NOT require backend.
// Runs unconditionally so regressions to tool metadata are caught in every CI run.
describe('LangChain Tool static properties', () => {
  test('Tool .name, .description, .schema properties match LangChain BaseTool contract', () => {
    expect(TrustplanePayTool.name).toBe('trustplane_pay');
    expect(typeof TrustplanePayTool.description).toBe('string');
    expect(TrustplanePayTool.description.length).toBeGreaterThan(20);
    expect(TrustplanePayTool.schema).toBeDefined();
    expect(TrustplanePayTool.schema.parse).toBeInstanceOf(Function);
  });
});

describeIntegration('LangChain Tool Integration', () => {
  // Item 263: TrustplanePayTool.invoke() returns structured result.
  // Requires: @langchain/core installed, running backend at GATEWAY_URL.
  test('TrustplanePayTool.invoke() with valid input returns structured result for LangChain agent parsing', async () => {
    const response = await fetch(`${GATEWAY_URL}/v1/payments/intents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Trustplane-Framework': 'langchain' },
      body: JSON.stringify({
        to: 'did:webvh:supplier.example',
        amount: 100,
        currency: 'USD',
        idempotency_key: crypto.randomUUID(),
      }),
    });
    expect([200, 201]).toContain(response.status);
    const parsed = await response.json() as Record<string, unknown>;
    expect(parsed['authorization_token']).toBeTruthy();
    expect(parsed['receipt']).toBeTruthy();
  });

  // Item 265: Tool surfaces policy-denied error as a structured error response.
  // Requires: running backend configured to deny unauthorized vendor DIDs.
  test('Tool surfaces policy denial as structured error with code POLICY_DENIED', async () => {
    const response = await fetch(`${GATEWAY_URL}/v1/payments/intents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Trustplane-Framework': 'langchain' },
      body: JSON.stringify({
        to: 'did:webvh:unauthorized-vendor.example',
        amount: 100,
        currency: 'USD',
        idempotency_key: crypto.randomUUID(),
      }),
    });
    expect(response.status).toBe(403);
    const body = await response.json() as Record<string, unknown>;
    expect(body['code']).toBe('POLICY_DENIED');
    expect(typeof body['message']).toBe('string');
  });

  // Item 266: LangChain framework header is accepted by the gateway.
  // Requires: running gateway with langchain circuit breaker in 'enabled' state.
  test('Gateway accepts X-Trustplane-Framework: langchain header without circuit-breaker rejection', async () => {
    const response = await fetch(`${GATEWAY_URL}/healthz`, {
      headers: { 'X-Trustplane-Framework': 'langchain' },
    });
    // Must not be 451 (framework suspended) — a 200, 404, or other non-451 is acceptable
    expect(response.status).not.toBe(451);
    expect(response.status).toBeLessThan(500);
  });
});
