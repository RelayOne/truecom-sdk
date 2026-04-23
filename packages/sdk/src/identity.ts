import { z } from 'zod';
import { DPoPManager } from './dpop';
import { TrustplaneError, ValidationError, AuthError, PolicyDeniedError, VelocityExceededError, ServerError } from './errors';
import { IdentityResponseSchema } from './schemas';

/** Schema for a monetary amount with value and ISO 4217 currency code. */
export const MoneyAmountSchema = z.object({
  value: z.number().nonnegative(),
  currency: z.string().length(3),  // ISO 4217
});

/** Schema for per-transaction, daily, and monthly spending velocity limits. */
export const VelocityLimitsSchema = z.object({
  perTransaction: z.number().nonnegative(),
  daily: z.number().nonnegative(),
  monthly: z.number().nonnegative(),
});

/** Schema for agent provisioning constraints including spending limits and vendor allowlists. */
export const IdentifyConstraintsSchema = z.object({
  maxAmount: MoneyAmountSchema,
  vendorAllowlist: z.array(z.string()).optional(),
  mccRestrictions: z.array(z.string()).optional(),
  velocityLimits: VelocityLimitsSchema.optional(),
  timeWindow: z.object({
    validFrom: z.date(),
    validUntil: z.date(),
  }).optional(),
}).strict().refine(
  (data) => !data.timeWindow || data.timeWindow.validUntil > data.timeWindow.validFrom,
  { message: 'validUntil must be after validFrom' }
);

export const IdentifyParamsSchema = z.object({
  name: z.string().min(1).max(256),
  scopes: z.array(z.string().min(1)).min(1),
  constraints: IdentifyConstraintsSchema,
  org_id: z.string().uuid().optional(),
}).strict();

export type IdentifyParams = z.infer<typeof IdentifyParamsSchema>;
export type IdentifyConstraints = z.infer<typeof IdentifyConstraintsSchema>;

/** Cryptographic credential returned after successful agent provisioning. */
export interface AgentCredential {
  /** SPIFFE ID uniquely identifying this agent. */
  spiffeId: string;
  /** DPoP-bound access token for authenticated API calls. */
  accessToken: string;
  /** DPoP proof manager bound to this credential's key pair. */
  dpopManager: DPoPManager;
  /** Delegation chain metadata linking this agent to its root authority. */
  delegationChain: {
    /** Root delegation ID in the chain. */
    rootId: string;
    /** Depth of this agent in the delegation hierarchy. */
    depth: number;
  };
  /** Trust tier (1 = highest, 3 = lowest) assigned by the platform. */
  tier: 1 | 2 | 3;
  /** Timestamp when this credential expires. */
  expiresAt: Date;

  /** Delegate to a sub-agent with reduced scope. */
  delegate(params: { to: string; scopes: string[]; constraints: IdentifyConstraints }): Promise<AgentCredential>;
}

/** Configuration for initializing a TrustplaneClient instance. */
export interface TrustplaneConfig {
  /** API key used to authenticate with the Trustplane gateway. */
  apiKey: string;
  /** Base URL of the Trustplane API (default: https://api.trustplane.io). */
  baseUrl?: string;
  /** Deployment environment; determines DPoP key storage strategy. */
  environment?: 'cloud' | 'airgapped';
  /** Organization ID to scope all operations to. */
  orgId?: string;
}

/** Main SDK entry point for provisioning agent credentials via the Trustplane identity API. */
export class TrustplaneClient {
  private config: TrustplaneConfig;
  private orgId: string | undefined;
  /** Stored Promise for DPoP initialization — assigned synchronously before the first await
   * so concurrent callers all await the same Promise and only one key pair is created. */
  private dpopManagerPromise: Promise<DPoPManager> | null = null;

  constructor(config: TrustplaneConfig) {
    if (!config.apiKey) throw new Error('apiKey is required');
    if (config.baseUrl !== undefined) {
      if (config.baseUrl === '') {
        throw new ValidationError([{ path: 'baseUrl', message: 'apiEndpoint must not be empty' }]);
      }
      if (!config.baseUrl.startsWith('http://') && !config.baseUrl.startsWith('https://')) {
        throw new ValidationError([{ path: 'baseUrl', message: 'apiEndpoint must start with http:// or https://' }]);
      }
    }
    this.config = {
      baseUrl: 'https://api.trustplane.io',
      environment: 'cloud',
      ...config,
    };
    this.orgId = config.orgId;
  }

  /**
   * Returns the DPoPManager for this client, creating it exactly once.
   * The Promise is assigned synchronously before any await, so concurrent
   * callers all await the same Promise — preventing double-init races.
   */
  private getDPoPManager(): Promise<DPoPManager> {
    if (!this.dpopManagerPromise) {
      // Assign synchronously (before the first await) so concurrent callers
      // share the same Promise and only one key pair is ever created.
      this.dpopManagerPromise = DPoPManager.create(
        this.config.environment ?? 'cloud',
      );
    }
    return this.dpopManagerPromise;
  }

  /** Returns the configured Trustplane API base URL. */
  get baseUrl(): string {
    return this.config.baseUrl!;
  }

  /** Returns the agent namespace with the identify method for provisioning credentials. */
  get agent() {
    return {
      identify: (params: IdentifyParams): Promise<AgentCredential> => this.identify(params),
    };
  }

  private async identify(params: IdentifyParams): Promise<AgentCredential> {
    const validated = IdentifyParamsSchema.parse(params);
    const dpop = await this.getDPoPManager();
    const baseUrl = this.config.baseUrl!;
    const apiKey = this.config.apiKey;

    // Step 1: Exchange API key for access token (with DPoP proof for cnf.jkt binding)
    const exchangeUrl = `${baseUrl}/v1/auth/apikey-exchange`;
    const exchangeProof = await dpop.generateProof('POST', exchangeUrl, apiKey);
    const exchangeRes = await fetch(exchangeUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'DPoP': exchangeProof,
      },
      body: JSON.stringify({ api_key: apiKey }),
    });

    if (!exchangeRes.ok) {
      throw new AuthError(`API key exchange failed: ${exchangeRes.status}`);
    }

    const exchangeRaw = await exchangeRes.json();
    if (!exchangeRaw || typeof exchangeRaw !== 'object' || typeof (exchangeRaw as Record<string, unknown>).access_token !== 'string') {
      throw new ServerError('Invalid API key exchange response: missing access_token');
    }
    const exchangeBody = exchangeRaw as { access_token: string; dpop_nonce?: string };
    const { access_token, dpop_nonce } = exchangeBody;
    if (dpop_nonce) {
      dpop.handleNonceHeader(dpop_nonce, `${baseUrl}/v1/auth/apikey-exchange`);
    }

    // Step 2: Provision agent credential
    const provisionUrl = `${baseUrl}/v1/agent/provision`;
    const proof = await dpop.generateProof('POST', provisionUrl, access_token);

    const provisionRes = await fetch(provisionUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `DPoP ${access_token}`,
        'DPoP': proof,
      },
      body: JSON.stringify({
        agent_name: validated.name,
        scopes: validated.scopes,
        max_amount: validated.constraints.maxAmount.value,
        currency: validated.constraints.maxAmount.currency,
        vendor_allowlist: validated.constraints.vendorAllowlist,
        mcc_restrictions: validated.constraints.mccRestrictions,
        velocity_limits: validated.constraints.velocityLimits ? {
          per_transaction: validated.constraints.velocityLimits.perTransaction,
          daily: validated.constraints.velocityLimits.daily,
          monthly: validated.constraints.velocityLimits.monthly,
        } : undefined,
        time_window: validated.constraints.timeWindow ? {
          valid_from: validated.constraints.timeWindow.validFrom,
          valid_until: validated.constraints.timeWindow.validUntil,
        } : undefined,
        org_id: (() => {
          const orgId = this.orgId ?? validated.org_id;
          if (!orgId) {
            throw new ValidationError([{ path: 'org_id', message: 'org_id is required — set orgId in TrustplaneClient config or pass org_id in identify params' }]);
          }
          return orgId;
        })(),
      }),
    });

    if (!provisionRes.ok) {
      const status = provisionRes.status;
      if (status === 401) throw new AuthError('Agent provision unauthorized');
      if (status === 403) throw new PolicyDeniedError('Agent provision denied by policy', 'provision');
      if (status === 429) throw new VelocityExceededError('Rate limited', undefined);
      throw new ServerError(`Agent provision failed: ${status}`);
    }

    const rawResult = await provisionRes.json();
    const parsed = IdentityResponseSchema.safeParse(rawResult);
    if (!parsed.success) {
      throw new ServerError(`Invalid provision response: ${parsed.error.message}`);
    }
    const result = parsed.data;

    // Handle DPoP nonce from response
    const nonce = provisionRes.headers.get('dpop-nonce');
    if (nonce) {
      dpop.handleNonceHeader(nonce, provisionUrl);
    }

    return {
      spiffeId: result.spiffe_id,
      accessToken: result.access_token,
      dpopManager: dpop,
      delegationChain: {
        rootId: result.delegation_chain.rootId ?? result.delegation_chain.root ?? '',
        depth: result.delegation_chain.depth,
      },
      // Safe cast: IdentityResponseSchema validates trust_tier as z.number().int().min(1).max(3)
      tier: result.trust_tier as 1 | 2 | 3,
      expiresAt: new Date(result.expires_at),
      delegate: async () => {
        throw new TrustplaneError('DELEGATION_NOT_CONFIGURED', 'Delegation requires explicit setup');
      },
    };
  }
}
