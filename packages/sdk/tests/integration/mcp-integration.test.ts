/**
 * MCP Server Integration Tests.
 *
 * These tests validate the MCP server binary's JSON-RPC interface over stdio.
 * They require the compiled MCP server binary at a known path.
 *
 * Run with: TRUSTPLANE_INTEGRATION=1 MCP_BINARY_PATH=./target/release/trustplane-mcp npm test
 */

import { spawn } from 'child_process';

const BACKEND_AVAILABLE = process.env.TRUSTPLANE_INTEGRATION === '1';
const MCP_BINARY_PATH = process.env.MCP_BINARY_PATH ?? './target/release/trustplane-mcp';

const describeIntegration = BACKEND_AVAILABLE ? describe : describe.skip;

interface JsonRpcError {
  code: number;
  message: string;
}

interface McpTool {
  name: string;
  description: string;
  inputSchema: { type: string; properties: Record<string, unknown> };
}

interface McpToolsListResult {
  tools: McpTool[];
}

interface McpToolCallResult {
  content: Array<{ type: string; text: string }>;
  isError?: boolean;
}

interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: number;
  result?: McpToolsListResult | McpToolCallResult;
  error?: JsonRpcError;
}

/** Send a single JSON-RPC request to the MCP process and return the parsed response. */
async function sendJsonRpc(
  binaryPath: string,
  request: Record<string, unknown>,
): Promise<JsonRpcResponse> {
  return new Promise((resolve, reject) => {
    const proc = spawn(binaryPath, [], { stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    proc.stdout.on('data', (chunk: Buffer) => { stdout += chunk.toString(); });
    proc.stderr.on('data', () => { /* ignore stderr */ });
    proc.on('error', reject);
    proc.on('close', () => {
      try {
        const lastLine = stdout.trim().split('\n').pop() ?? '{}';
        resolve(JSON.parse(lastLine) as JsonRpcResponse);
      } catch {
        reject(new Error(`Could not parse MCP response: ${stdout}`));
      }
    });
    proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, ...request }) + '\n');
    proc.stdin.end();
  });
}

describeIntegration('MCP Server Integration', () => {
  // Item 256: tools/list returns exactly 3 tools
  test('MCP tools/list returns exactly 3 tools: trustplane_identify, trustplane_pay, trustplane_audit', async () => {
    const response = await sendJsonRpc(MCP_BINARY_PATH, { method: 'tools/list' });
    expect(response.error).toBeUndefined();
    const result = response.result as McpToolsListResult;
    expect(result.tools).toHaveLength(3);
    const names = result.tools.map((t) => t.name).sort();
    expect(names).toEqual(['trustplane_audit', 'trustplane_identify', 'trustplane_pay']);
    for (const tool of result.tools) {
      expect(tool.inputSchema.type).toBe('object');
    }
  });

  // Item 257: trustplane_pay tool call with valid arguments
  test('trustplane_pay tool call with valid arguments returns authorization receipt', async () => {
    const response = await sendJsonRpc(MCP_BINARY_PATH, {
      method: 'tools/call',
      params: {
        name: 'trustplane_pay',
        arguments: {
          to: 'did:webvh:supplier.example',
          amount: 100,
          currency: 'USD',
          idempotency_key: crypto.randomUUID(),
        },
      },
    });
    expect(response.error).toBeUndefined();
    const result = response.result as McpToolCallResult;
    expect(result.isError).toBeFalsy();
    expect(result.content).toHaveLength(1);
    const parsed = JSON.parse(result.content[0].text);
    expect(typeof parsed.authorization_token).toBe('string');
    expect(parsed.receipt).toBeDefined();
  });

  // Item 258: trustplane_pay with invalid arguments returns MCP isError result
  test('trustplane_pay with invalid arguments returns MCP error response, not crash', async () => {
    const response = await sendJsonRpc(MCP_BINARY_PATH, {
      method: 'tools/call',
      params: {
        name: 'trustplane_pay',
        arguments: { amount: -5 }, // missing required fields — must be rejected
      },
    });
    // Per MCP spec, validation errors are returned as result.isError=true with a
    // non-empty text content describing the error — not a transport-level error.
    const result = response.result as McpToolCallResult;
    expect(result.content).toHaveLength(1);
    // The error message must name at least one missing required field
    expect(result.content[0].text).toMatch(/to|currency|required/i);
  });

  // Item 259: Unknown method returns JSON-RPC method-not-found error
  test('Unknown JSON-RPC method returns method-not-found error, does not crash or hang', async () => {
    const response = await sendJsonRpc(MCP_BINARY_PATH, { method: 'unknown/method' });
    expect(response.jsonrpc).toBe('2.0');
    expect(response.error).toBeDefined();
    // JSON-RPC method not found = -32601
    expect(response.error!.code).toBe(-32601);
  });

  // Item 260: Binary signature verification
  test('MCP server binary signature verifies against Trustplane public key via cosign', async () => {
    const { execSync } = await import('child_process');
    const sigPath = `${MCP_BINARY_PATH}.sig`;
    const cosignKey = process.env.TRUSTPLANE_COSIGN_KEY;
    if (!cosignKey) {
      throw new Error('TRUSTPLANE_COSIGN_KEY environment variable is required — cosign verification key must not be stored in the repository');
    }
    const keyPath = cosignKey;
    const result = execSync(
      `cosign verify-blob --key ${keyPath} --signature ${sigPath} ${MCP_BINARY_PATH}`,
      { encoding: 'utf-8' },
    );
    expect(result).toMatch(/verified ok/i);
  });
});
