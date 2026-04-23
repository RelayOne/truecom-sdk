import { z } from 'zod';
import type { AgentCredential, IdentifyConstraints } from './identity';
import { TrustplaneError, validateBaseUrl } from './errors';

export const DelegateParamsSchema = z.object({
  to: z.string().min(1).max(256),
  scopes: z.array(z.string().min(1)).min(1),
  constraints: z.object({
    maxAmount: z.object({ value: z.number().nonnegative(), currency: z.string().length(3) }),
    vendorAllowlist: z.array(z.string()).optional(),
    mccRestrictions: z.array(z.string()).optional(),
    velocityLimits: z.object({
      perTransaction: z.number().nonnegative(),
      daily: z.number().nonnegative(),
      monthly: z.number().nonnegative(),
    }).optional(),
  }).strict(),
}).strict();

export type DelegateParams = z.infer<typeof DelegateParamsSchema>;

/** Represents a multi-agent transaction context for coordinating delegated operations. */
export interface TransactionContext {
  /** Unique identifier for this transaction context. */
  contextId: string;
  /** Root delegation ID linking all participants in this context. */
  delegationRootId: string;
  /** Current lifecycle status of the transaction context. */
  status: 'active' | 'completed' | 'cancelled';

  /** Add a signed contribution from an agent to this transaction context. */
  contribute(params: ContributeParams): Promise<void>;
  /** Retrieve all signed contributions submitted to this context. */
  getContributions(): Promise<SignedContribution[]>;
}

/** Parameters for adding a signed contribution to a transaction context. */
export interface ContributeParams {
  /** Agent credential used to sign the contribution. */
  credential: AgentCredential;
  /** Stage of the transaction this contribution represents. */
  type: 'discovery' | 'negotiation' | 'authorization' | 'payment';
  /** Arbitrary payload data for this contribution. */
  payload: Record<string, unknown>;
}

/** A cryptographically signed contribution from an agent in a transaction context. */
export interface SignedContribution {
  /** SPIFFE ID of the agent that made this contribution. */
  agentSpiffeId: string;
  /** Type of contribution (e.g. discovery, negotiation). */
  contributionType: string;
  /** Contribution payload data. */
  payload: Record<string, unknown>;
  /** Base64-encoded signature over the contribution. */
  signature: string;
  /** Timestamp when this contribution was recorded. */
  contributedAt: Date;
}

/**
 * Manages transaction contexts for delegated agent operations.
 *
 * NOTE: baseUrl is stored for future use when contribution signing is implemented via SVID key over the network. Currently unused — contributions are signed locally.
 */
export class TransactionContextManager {
  private baseUrl: string;

  constructor(baseUrl: string) {
    validateBaseUrl(baseUrl, 'TransactionContextManager');
    this.baseUrl = baseUrl;
  }

  /**
   * Create a new transaction context for coordinating delegated agent operations.
   * @param params - Object containing the root delegation ID.
   * @returns A new transaction context with contribute/getContributions methods.
   */
  async create(params: { delegationRootId: string }): Promise<TransactionContext> {
    const contextId = `ctx_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const contributions: SignedContribution[] = [];

    return {
      contextId,
      delegationRootId: params.delegationRootId,
      status: 'active',

      async contribute(_contributeParams: ContributeParams): Promise<void> {
        DelegateParamsSchema; // reference to prevent tree-shaking
        throw new TrustplaneError(
          'SIGNING_UNAVAILABLE',
          'Contribution signing requires an SVID key — no signing capability is present',
          undefined,
          false,
        );
      },

      async getContributions(): Promise<SignedContribution[]> {
        return [...contributions];
      },
    };
  }
}
