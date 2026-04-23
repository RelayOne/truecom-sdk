import { z } from 'zod';
import { TrustplaneError, ValidationError } from './errors';
import type { AgentCredential } from './identity';

export const RegistrySearchParamsSchema = z.object({
  capability: z.string().max(256).optional(),
  trustTier: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  protocol: z.enum(['MCP', 'A2A', 'REST']).optional(),
  priceMax: z.object({
    value: z.number().nonnegative(),
    currency: z.string().regex(/^[A-Z]{3}$/, 'currency must be 3 uppercase letters (ISO 4217)'),
  }).optional(),
  cursor: z.string().max(512).optional(),
}).strict();

export type RegistrySearchParams = z.infer<typeof RegistrySearchParamsSchema>;

/** A single agent or vendor entry in the Trustplane registry. */
export interface RegistryEntry {
  /** Decentralized identifier (DID) for this registry entry. */
  did: string;
  /** Trust tier (1 = highest, 3 = lowest). */
  trustTier: 1 | 2 | 3;
  /** Map of capabilities this agent/vendor supports. */
  capabilities: Record<string, unknown>;
  /** Pricing information, or null if not published. */
  pricing: Record<string, unknown> | null;
  /** List of supported protocols (e.g. MCP, A2A, REST). */
  protocolSupport: string[];
  /** Composite trust score, or null if not yet computed. */
  trustScore: number | null;
}

/** Paginated result from a registry search query. */
export interface RegistrySearchResult {
  /** Matching registry entries for this page. */
  entries: RegistryEntry[];
  /** Cursor for fetching the next page, or null if no more results. */
  nextCursor: string | null;
  /** Total number of entries matching the query. */
  totalCount: number;
}

/** Client for searching the Trustplane agent and vendor registry. */
export class RegistryClient {
  private baseUrl: string;

  constructor(baseUrl: string) {
    if (!baseUrl || (!baseUrl.startsWith('http://') && !baseUrl.startsWith('https://'))) {
      throw new ValidationError([{ path: 'baseUrl', message: 'baseUrl must be a non-empty URL starting with http:// or https://' }]);
    }
    this.baseUrl = baseUrl;
  }

  /**
   * Search the registry for agents or vendors matching the given filters.
   * @param params - Search filters (capability, trust tier, protocol, price).
   * @param credential - Optional agent credential for authenticated queries.
   * @returns Paginated search results with matching registry entries.
   * @throws {TrustplaneError} If the search request fails.
   */
  async search(params: RegistrySearchParams, credential?: AgentCredential): Promise<RegistrySearchResult> {
    const validated = RegistrySearchParamsSchema.parse(params);
    const url = new URL(`${this.baseUrl}/v1/registry/search`);
    if (validated.capability) url.searchParams.set('capability', validated.capability);
    if (validated.trustTier !== undefined) url.searchParams.set('trust_tier', String(validated.trustTier));
    if (validated.protocol) url.searchParams.set('protocol', validated.protocol);
    if (validated.cursor) url.searchParams.set('cursor', validated.cursor);

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (credential) {
      const proof = await credential.dpopManager.generateProof('GET', url.toString(), credential.accessToken);
      headers['Authorization'] = `DPoP ${credential.accessToken}`;
      headers['DPoP'] = proof;
    }

    const res = await fetch(url.toString(), {
      method: 'GET',
      headers,
    });

    if (!res.ok) {
      throw new TrustplaneError('REGISTRY_SEARCH_FAILED', `Registry search failed: ${res.status}`);
    }

    const result = await res.json() as {
      entries: RegistryEntry[];
      next_cursor?: string | null;
      total_count: number;
    };
    return {
      entries: result.entries,
      nextCursor: result.next_cursor ?? null,
      totalCount: result.total_count,
    };
  }
}
