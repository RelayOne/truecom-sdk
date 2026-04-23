"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RegistryClient = exports.RegistrySearchParamsSchema = void 0;
const zod_1 = require("zod");
const errors_1 = require("./errors");
exports.RegistrySearchParamsSchema = zod_1.z.object({
    capability: zod_1.z.string().max(256).optional(),
    trustTier: zod_1.z.union([zod_1.z.literal(1), zod_1.z.literal(2), zod_1.z.literal(3)]).optional(),
    protocol: zod_1.z.enum(['MCP', 'A2A', 'REST']).optional(),
    priceMax: zod_1.z.object({
        value: zod_1.z.number().nonnegative(),
        currency: zod_1.z.string().regex(/^[A-Z]{3}$/, 'currency must be 3 uppercase letters (ISO 4217)'),
    }).optional(),
    cursor: zod_1.z.string().max(512).optional(),
}).strict();
/** Client for searching the Trustplane agent and vendor registry. */
class RegistryClient {
    baseUrl;
    constructor(baseUrl) {
        if (!baseUrl || (!baseUrl.startsWith('http://') && !baseUrl.startsWith('https://'))) {
            throw new errors_1.ValidationError([{ path: 'baseUrl', message: 'baseUrl must be a non-empty URL starting with http:// or https://' }]);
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
    async search(params, credential) {
        const validated = exports.RegistrySearchParamsSchema.parse(params);
        const url = new URL(`${this.baseUrl}/v1/registry/search`);
        if (validated.capability)
            url.searchParams.set('capability', validated.capability);
        if (validated.trustTier !== undefined)
            url.searchParams.set('trust_tier', String(validated.trustTier));
        if (validated.protocol)
            url.searchParams.set('protocol', validated.protocol);
        if (validated.cursor)
            url.searchParams.set('cursor', validated.cursor);
        const headers = { 'Content-Type': 'application/json' };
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
            throw new errors_1.TrustplaneError('REGISTRY_SEARCH_FAILED', `Registry search failed: ${res.status}`);
        }
        const result = await res.json();
        return {
            entries: result.entries,
            nextCursor: result.next_cursor ?? null,
            totalCount: result.total_count,
        };
    }
}
exports.RegistryClient = RegistryClient;
//# sourceMappingURL=registry.js.map