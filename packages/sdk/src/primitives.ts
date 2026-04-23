import { z } from 'zod';

// --- Zod schemas ---

export const DiscoverySpecSchema = z.object({
  capability: z.string().min(1).max(256),
  minTrust: z.number().min(0).max(1).optional(),
  maxPriceCents: z.number().int().positive().optional(),
  requireFrameworks: z.array(z.string()).optional(),
  sovereigntyRequired: z.boolean().optional(),
  tags: z.array(z.string()).optional(),
  limit: z.number().int().min(1).max(100).default(20),
});

export type DiscoverySpec = z.infer<typeof DiscoverySpecSchema>;

export const HireParamsSchema = z.object({
  provider: z.string().regex(/^did:[a-z]+:.+/),
  task: z.unknown(),
  maxCost: z.object({ value: z.string(), currency: z.string().length(3) }),
  payFrom: z.union([
    z.literal('balance'),
    z.literal('credit'),
    z.object({
      rail: z.enum(['x402', 'stripe']),
      wallet: z.string().optional(),
      paymentMethodId: z.string().optional(),
    }),
  ]),
  verification: z.enum(['auto', 'manual', 'skip']).default('auto'),
  idempotencyKey: z.string().min(8).max(128).optional(),
});

export type HireParams = z.infer<typeof HireParamsSchema>;

export const VerifyOutputParamsSchema = z.object({
  contractId: z.string().uuid(),
  tier: z.enum(['optimistic', 'challenged', 'arbitration']).default('optimistic'),
  output: z.unknown(),
});

export type VerifyOutputParams = z.infer<typeof VerifyOutputParamsSchema>;

export const SettleParamsSchema = z.object({
  contractId: z.string().uuid(),
  idempotencyKey: z.string().min(8).max(128).optional(),
});

export type SettleParams = z.infer<typeof SettleParamsSchema>;

export const DisputeParamsSchema = z.object({
  contractId: z.string().uuid(),
  code: z.enum([
    'quality_shortfall', 'non_delivery', 'partial_delivery', 'spec_mismatch',
    'late_delivery', 'unauthorized_charge', 'fraud', 'pii_violation',
    'capability_misrepresentation', 'policy_violation', 'duplicate_charge',
    'wrong_counterparty', 'other',
  ]),
  evidence: z.string().min(1).max(16_384),
});

export type DisputeParams = z.infer<typeof DisputeParamsSchema>;

export const WrapParamsSchema = z.object({
  rail: z.enum(['x402', 'stripe', 'ap2', 'tap', 'mpp', 'acp']),
  endpoint: z.string().url(),
  payment: z.object({ amount: z.string(), currency: z.string() }),
  body: z.unknown().optional(),
  headers: z.record(z.string()).optional(),
  method: z.enum(['GET', 'POST', 'PUT', 'DELETE', 'PATCH']).optional().default('POST'),
});

export type WrapParams = z.input<typeof WrapParamsSchema>;

// --- VerifyOption functional option pattern (mirrors Go SDK) ---

/** Configuration accumulated by VerifyOption functions. */
interface VerifyConfig {
  tier: string;
  tierSet: boolean;
  tierBadVal: string;
}

/** A functional option that mutates a VerifyConfig. */
export type VerifyOption = (cfg: VerifyConfig) => void;

/** Tier constants accepted by the gateway verify-output endpoint. */
export const TierOptimistic  = 'optimistic';
export const TierChallenged  = 'challenged';
export const TierArbitration = 'arbitration';

const validTiers = new Set([TierOptimistic, TierChallenged, TierArbitration]);

/**
 * withTier returns a VerifyOption that sets the verification tier.
 * Valid values are TierOptimistic, TierChallenged, and TierArbitration.
 * Passing an invalid tier causes the subsequent verifyOutput() call to
 * reject with a ValidationError before making any HTTP request.
 */
export function withTier(tier: string): VerifyOption {
  return (cfg) => {
    cfg.tierSet = true;
    if (!validTiers.has(tier)) {
      cfg.tierBadVal = tier;
      return;
    }
    cfg.tier = tier;
  };
}

// --- Response types ---

export interface Provider {
  did: string;
  trustScore: number;
  registryTier: string;
  capabilities: string[];
  pricing?: { type: string; perCallCents?: number; currency: string };
  deliveryGuaranteed?: boolean;
}

export interface HireResult {
  contractId: string;
  escrowId: string;
  feeEstimateCents: number;
  routeComplexity: string;
  status: string;
}

export interface VerificationResult {
  contractId: string;
  tier: string;
  passed: boolean;
  checks: Array<{ name: string; passed: boolean; score?: number; details?: string }>;
}

export interface SettleTicket {
  ticketId: string;
  contractId: string;
  status: string;
  estimatedSettlementTime: string;
}

export interface DisputeHandle {
  disputeId: string;
  contractId: string;
  code: string;
  state: string;
}

export interface WrapResult {
  wrapId: string;
  status: string;
  rail: string;
  reputationRecorded: boolean;
}

export interface ControlPlane {
  type?: string;
  url?: string;
  enforcement: 'none' | 'preferred' | 'required';
  healthy?: boolean;
}

export interface ProviderRegistryEntry {
  did: string;
  registryTier?: string;
  trustScore?: number;
  controlPlane?: ControlPlane;
}

// --- Internal API response shapes ---

interface FindApiResponse {
  providers?: Provider[];
}

interface HireApiResponse {
  contract_id: string;
  escrow_id: string;
  fee_estimate_cents: number;
  route_complexity: string;
  status: string;
}

interface PayApiResponse {
  authorization_token: string;
}

interface VerifyApiResponse {
  contract_id: string;
  tier: string;
  passed: boolean;
  checks: Array<{ name: string; passed: boolean; score?: number; details?: string }>;
}

interface SettleApiResponse {
  ticket_id: string;
  contract_id: string;
  status: string;
  estimated_settlement_time: string;
}

interface DisputeApiResponse {
  dispute_id: string;
  contract_id: string;
  code: string;
  state: string;
}

interface WrapApiResponse {
  wrap_id: string;
  status: string;
  rail: string;
  reputation_recorded: boolean;
}

interface FetchApiResponse {
  fetch_id: string;
  status: string;
}

interface RegistryApiResponse {
  did: string;
  registry_tier?: string;
  trust_score?: number;
  control_plane?: ControlPlane | null;
}

// --- Client ---

export interface PrimitivesConfig {
  baseUrl: string;
  apiKey: string;
  agentDid?: string;
  /**
   * Optional Ed25519 private key (32 raw bytes) used to sign control-plane
   * hire requests. When set, every POST to a provider's Router-Core endpoint
   * includes `X-TrustPlane-Signature: base64(Ed25519Sign(key,
   * "POST./v1/hire.<timestamp_ms>.<sha256hex(body)>"))`.
   */
  signingKey?: Uint8Array;
}

async function post<T>(config: PrimitivesConfig, path: string, body: unknown): Promise<T> {
  const res = await fetch(`${config.baseUrl}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'unknown' }));
    throw new Error(`TrustPlane API error ${res.status}: ${JSON.stringify(err)}`);
  }
  return res.json() as Promise<T>;
}

async function getRegistryEntry(
  config: PrimitivesConfig,
  providerDid: string,
): Promise<ProviderRegistryEntry | null> {
  const encodedDid = encodeURIComponent(providerDid);
  const res = await fetch(`${config.baseUrl}/v1/registry/did/${encodedDid}`, {
    headers: { 'Authorization': `Bearer ${config.apiKey}` },
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Registry lookup failed: HTTP ${res.status}`);
  }
  const data = await res.json() as RegistryApiResponse;
  return {
    did: data.did,
    registryTier: data.registry_tier,
    trustScore: data.trust_score,
    controlPlane: data.control_plane ?? undefined,
  };
}

/**
 * Compute Ed25519 signature for a control-plane hire request.
 * Signing input: "POST./v1/hire.<timestamp_ms>.<sha256hex(body)>"
 * Returns base64-encoded signature, or null if no signing key is provided.
 */
async function computeSignature(
  signingKey: Uint8Array | undefined,
  timestamp: string,
  bodyBytes: Uint8Array,
): Promise<string | null> {
  if (!signingKey) return null;
  const hashBuffer = await crypto.subtle.digest('SHA-256', bodyBytes);
  const hashHex = Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const signingInput = `POST./v1/hire.${timestamp}.${hashHex}`;
  const keyObj = await crypto.subtle.importKey(
    'raw',
    signingKey,
    { name: 'Ed25519' },
    false,
    ['sign'],
  );
  const sigBuffer = await crypto.subtle.sign('Ed25519', keyObj, new TextEncoder().encode(signingInput));
  return btoa(String.fromCharCode(...new Uint8Array(sigBuffer)));
}

async function postToControlPlane(
  controlPlaneUrl: string,
  body: unknown,
  extraHeaders: Record<string, string>,
  signingKey?: Uint8Array,
): Promise<HireApiResponse> {
  const url = `${controlPlaneUrl.replace(/\/$/, '')}/v1/hire`;
  const bodyStr = JSON.stringify(body);
  const bodyBytes = new TextEncoder().encode(bodyStr);
  const timestamp = extraHeaders['X-TrustPlane-Timestamp'] ?? Date.now().toString();

  const allHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    ...extraHeaders,
  };

  const sig = await computeSignature(signingKey, timestamp, bodyBytes);
  if (sig !== null) {
    allHeaders['X-TrustPlane-Signature'] = sig;
  }

  const res = await fetch(url, {
    method: 'POST',
    headers: allHeaders,
    body: bodyStr,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'unknown' }));
    throw new Error(`Router-Core error ${res.status}: ${JSON.stringify(err)}`);
  }
  return res.json() as Promise<HireApiResponse>;
}

function mapHireResult(data: HireApiResponse): HireResult {
  return {
    contractId:       data.contract_id,
    escrowId:         data.escrow_id,
    feeEstimateCents: data.fee_estimate_cents,
    routeComplexity:  data.route_complexity,
    status:           data.status,
  };
}

export class PrimitivesClient {
  constructor(private config: PrimitivesConfig) {}

  async find(spec: DiscoverySpec): Promise<Provider[]> {
    const validated = DiscoverySpecSchema.parse(spec);
    const data = await post<FindApiResponse>(this.config, '/v1/find', validated);
    return data.providers ?? [];
  }

  async hire(params: HireParams): Promise<HireResult> {
    const validated = HireParamsSchema.parse(params);

    // B8: Lookup provider registry entry for control_plane routing
    const registryEntry = await getRegistryEntry(this.config, validated.provider);
    const cp = registryEntry?.controlPlane;

    const body = {
      provider_did: validated.provider,
      task: validated.task,
      max_cost_cents: Math.round(parseFloat(validated.maxCost.value) * 100),
      currency: validated.maxCost.currency,
      pay_from: typeof validated.payFrom === 'string' ? validated.payFrom : validated.payFrom.rail,
      verification: validated.verification,
      idempotency_key: validated.idempotencyKey,
    };

    // Identity headers for Router-Core routing.
    // X-TrustPlane-Signature: BLOCKED(B8-SIG) — SDK doesn't hold signing key.
    const timestamp = Date.now().toString();
    const signatureHeaders: Record<string, string> = {
      'X-TrustPlane-DID':         this.config.agentDid ?? '',
      'X-TrustPlane-Timestamp':   timestamp,
      'X-TrustPlane-Contract-ID': 'pre-contract',
    };

    if (cp && cp.enforcement === 'required' && cp.url) {
      const data = await postToControlPlane(cp.url, body, signatureHeaders, this.config.signingKey);
      return mapHireResult(data);
    }

    if (cp && cp.enforcement === 'preferred' && cp.url) {
      try {
        const data = await postToControlPlane(cp.url, body, signatureHeaders, this.config.signingKey);
        return mapHireResult(data);
      } catch {
        // fall through to direct path
      }
    }

    const data = await post<HireApiResponse>(this.config, '/v1/hire', body);
    return mapHireResult(data);
  }

  async pay(contractId: string): Promise<{ authorizationToken: string }> {
    const data = await post<PayApiResponse>(this.config, '/v1/pay', {
      contract_id: contractId,
    });
    return { authorizationToken: data.authorization_token };
  }

  async verifyOutput(
    contractId: string,
    output: unknown,
    ...verifyOpts: VerifyOption[]
  ): Promise<VerificationResult> {
    const cfg: VerifyConfig = { tier: TierOptimistic, tierSet: false, tierBadVal: '' };
    for (const opt of verifyOpts) opt(cfg);
    if (cfg.tierSet && cfg.tierBadVal) {
      throw Object.assign(
        new Error(`invalid verification tier: "${cfg.tierBadVal}"`),
        { field: 'tier', code: 'validation_error' },
      );
    }
    const data = await post<VerifyApiResponse>(this.config, '/v1/verify-output', {
      contract_id: contractId,
      tier: cfg.tier,
      output,
    });
    return {
      contractId: data.contract_id,
      tier: data.tier,
      passed: data.passed,
      checks: data.checks,
    };
  }

  async settle(contractId: string, opts?: { idempotencyKey?: string }): Promise<SettleTicket> {
    const data = await post<SettleApiResponse>(this.config, '/v1/settle', {
      contract_id: contractId,
      idempotency_key: opts?.idempotencyKey,
    });
    return {
      ticketId: data.ticket_id,
      contractId: data.contract_id,
      status: data.status,
      estimatedSettlementTime: data.estimated_settlement_time,
    };
  }

  async dispute(contractId: string, params: { code: string; evidence: string }): Promise<DisputeHandle> {
    DisputeParamsSchema.parse({ contractId, ...params });
    const data = await post<DisputeApiResponse>(this.config, '/v1/dispute', {
      contract_id: contractId,
      code: params.code,
      evidence: params.evidence,
    });
    return {
      disputeId: data.dispute_id,
      contractId: data.contract_id,
      code: data.code,
      state: data.state,
    };
  }

  async wrap(params: WrapParams): Promise<WrapResult> {
    const validated = WrapParamsSchema.parse(params);
    const data = await post<WrapApiResponse>(this.config, '/v1/wrap', {
      rail: validated.rail,
      endpoint: validated.endpoint,
      amount_cents: Math.round(parseFloat(validated.payment.amount) * 100),
      currency: validated.payment.currency,
      body: validated.body,
      headers: validated.headers,
      method: validated.method,
    });
    return {
      wrapId: data.wrap_id,
      status: data.status,
      rail: data.rail,
      reputationRecorded: data.reputation_recorded,
    };
  }

  async fetch(url: string, opts?: { maxPaymentCents?: number }): Promise<{ fetchId: string; status: string }> {
    const data = await post<FetchApiResponse>(this.config, '/v1/fetch', {
      url,
      max_payment_cents: opts?.maxPaymentCents,
    });
    return { fetchId: data.fetch_id, status: data.status };
  }
}
