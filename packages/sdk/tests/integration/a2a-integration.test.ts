/**
 * A2A Agent Integration Tests.
 *
 * These tests validate the A2A agent's HTTP interface: Agent Card endpoint,
 * task submission, and task status retrieval.
 *
 * Run with: TRUSTPLANE_INTEGRATION=1 npm test -- --testPathPattern integration
 */

const BACKEND_AVAILABLE = process.env.TRUSTPLANE_INTEGRATION === '1';
const A2A_AGENT_URL = process.env.A2A_AGENT_URL ?? 'http://localhost:3000';

const describeIntegration = BACKEND_AVAILABLE ? describe : describe.skip;

describeIntegration('A2A Agent Integration', () => {
  // Item 269: Agent Card endpoint
  test('GET /.well-known/agent.json returns valid Agent Card with DPoP and mTLS security schemes', async () => {
    if (!BACKEND_AVAILABLE) { return; }

    const response = await fetch(`${A2A_AGENT_URL}/.well-known/agent.json`);
    expect(response.status).toBe(200);
    const card = await response.json() as Record<string, unknown>;

    expect(card['name']).toBe('Trustplane Payment Agent');
    expect(card['version']).toBeTruthy();
    expect(card['capabilities']).toEqual({ identify: true, pay: true, audit: true });
    const security = card['securitySchemes'] as Record<string, Record<string, unknown>>;
    expect(security['dpop']['type']).toBe('http');
    expect(security['dpop']['scheme']).toBe('dpop');
    expect(security['mtls']['type']).toBe('mutualTLS');
    expect(card['skills'] as unknown[]).toHaveLength(3);
  });

  // Item 270: Task submission for payment
  test('A2A task submission for payment returns task with completed status and receipt artifact', async () => {
    if (!BACKEND_AVAILABLE) { return; }

    const response = await fetch(`${A2A_AGENT_URL}/tasks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        skill: 'pay',
        input: {
          to: 'did:webvh:supplier.example',
          amount: 100,
          currency: 'USD',
          idempotency_key: crypto.randomUUID(),
        },
      }),
    });
    const task = await response.json() as Record<string, unknown>;
    expect(task['status']).toBe('completed');
    const taskResult = task['result'] as Record<string, unknown>;
    expect(taskResult['type']).toBe('payment_receipt');
    const taskData = taskResult['data'] as Record<string, unknown>;
    expect(taskData['authorization_token']).toBeTruthy();
  });

  // Item 271: Task with invalid parameters returns failed status
  test('A2A task with invalid payment parameters returns task with failed status and structured error', async () => {
    if (!BACKEND_AVAILABLE) { return; }

    const response = await fetch(`${A2A_AGENT_URL}/tasks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        skill: 'pay',
        input: { to: 'not-a-did', amount: -5 },
      }),
    });
    const task = await response.json() as Record<string, unknown>;
    expect(task['status']).toBe('failed');
    const taskError = task['error'] as Record<string, unknown>;
    expect(taskError['code']).toBeTruthy();
    expect(taskError['message']).toBeTruthy();
  });
});
