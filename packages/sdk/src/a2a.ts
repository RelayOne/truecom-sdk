import { TrustplaneError } from './errors.js';

export interface AgentCard {
  name: string;
  description: string;
  url: string;
  version: string;
  capabilities: Record<string, boolean>;
  securitySchemes: Record<string, SecurityScheme>;
  skills: Skill[];
}

export interface SecurityScheme {
  type: string;
  scheme?: string;
  description: string;
}

export interface Skill {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export function generateAgentCard(baseUrl: string, version: string): AgentCard {
  if (!baseUrl || typeof baseUrl !== 'string' || baseUrl.trim() === '') {
    throw new TrustplaneError(
      'INVALID_BASE_URL',
      'baseUrl must be a non-empty string',
    );
  }
  if (!baseUrl.startsWith('http://') && !baseUrl.startsWith('https://')) {
    throw new TrustplaneError(
      'INVALID_BASE_URL',
      'baseUrl must start with http:// or https://',
    );
  }
  if (!version || typeof version !== 'string' || version.trim() === '') {
    throw new TrustplaneError(
      'INVALID_VERSION',
      'version must be a non-empty string',
    );
  }
  if (version.length > 32) {
    throw new TrustplaneError(
      'INVALID_VERSION',
      'version must be 32 characters or fewer',
    );
  }
  return {
    name: 'Trustplane Payment Agent',
    description: 'AI agent payment infrastructure — identity, authorization, settlement, and audit in three function calls',
    url: baseUrl,
    version,
    capabilities: { identify: true, pay: true, audit: true },
    securitySchemes: {
      dpop: { type: 'http', scheme: 'dpop', description: 'RFC 9449 DPoP proof-of-possession' },
      ap2: { type: 'http', scheme: 'ap2-mandate', description: 'AP2 cryptographic payment mandate' },
      // 8.3: mTLS removed — advertising mutualTLS without implementation misleads integrators.
      // Re-add when mTLS is implemented in the gateway with SPIFFE SVID verification.
    },
    skills: [
      { name: 'identify', description: 'Provision agent credential', inputSchema: {} },
      { name: 'pay', description: 'Execute compliant payment', inputSchema: {} },
      { name: 'audit', description: 'Query audit trail', inputSchema: {} },
      {
        name: 'payment',
        description: 'AP2 mandate-based agent payment',
        inputSchema: {
          type: 'object',
          properties: {
            agent_did: { type: 'string', description: 'DID of the agent initiating the payment' },
            vendor_did: { type: 'string', description: 'DID of the vendor/merchant' },
            amount: { type: 'number', description: 'Payment amount in smallest currency unit' },
            currency: { type: 'string', description: 'Currency code (e.g., USD, EUR)' },
            scope: { type: 'string', description: 'Mandate scope (e.g., one-time, recurring:monthly)' },
            mandate_signature: { type: 'string', description: 'Hex-encoded Ed25519 mandate signature' },
          },
          required: ['agent_did', 'vendor_did', 'amount', 'currency', 'scope', 'mandate_signature'],
        },
      },
    ],
  };
}
