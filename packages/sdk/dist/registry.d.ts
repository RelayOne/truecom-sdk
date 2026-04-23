import { z } from 'zod';
import type { AgentCredential } from './identity';
export declare const RegistrySearchParamsSchema: z.ZodObject<{
    capability: z.ZodOptional<z.ZodString>;
    trustTier: z.ZodOptional<z.ZodUnion<[z.ZodLiteral<1>, z.ZodLiteral<2>, z.ZodLiteral<3>]>>;
    protocol: z.ZodOptional<z.ZodEnum<["MCP", "A2A", "REST"]>>;
    priceMax: z.ZodOptional<z.ZodObject<{
        value: z.ZodNumber;
        currency: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        currency: string;
        value: number;
    }, {
        currency: string;
        value: number;
    }>>;
    cursor: z.ZodOptional<z.ZodString>;
}, "strict", z.ZodTypeAny, {
    capability?: string | undefined;
    trustTier?: 2 | 1 | 3 | undefined;
    protocol?: "MCP" | "A2A" | "REST" | undefined;
    priceMax?: {
        currency: string;
        value: number;
    } | undefined;
    cursor?: string | undefined;
}, {
    capability?: string | undefined;
    trustTier?: 2 | 1 | 3 | undefined;
    protocol?: "MCP" | "A2A" | "REST" | undefined;
    priceMax?: {
        currency: string;
        value: number;
    } | undefined;
    cursor?: string | undefined;
}>;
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
export declare class RegistryClient {
    private baseUrl;
    constructor(baseUrl: string);
    /**
     * Search the registry for agents or vendors matching the given filters.
     * @param params - Search filters (capability, trust tier, protocol, price).
     * @param credential - Optional agent credential for authenticated queries.
     * @returns Paginated search results with matching registry entries.
     * @throws {TrustplaneError} If the search request fails.
     */
    search(params: RegistrySearchParams, credential?: AgentCredential): Promise<RegistrySearchResult>;
}
//# sourceMappingURL=registry.d.ts.map