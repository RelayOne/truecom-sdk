"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TransactionContextManager = exports.DelegateParamsSchema = void 0;
const zod_1 = require("zod");
const errors_1 = require("./errors");
exports.DelegateParamsSchema = zod_1.z.object({
    to: zod_1.z.string().min(1).max(256),
    scopes: zod_1.z.array(zod_1.z.string().min(1)).min(1),
    constraints: zod_1.z.object({
        maxAmount: zod_1.z.object({ value: zod_1.z.number().nonnegative(), currency: zod_1.z.string().length(3) }),
        vendorAllowlist: zod_1.z.array(zod_1.z.string()).optional(),
        mccRestrictions: zod_1.z.array(zod_1.z.string()).optional(),
        velocityLimits: zod_1.z.object({
            perTransaction: zod_1.z.number().nonnegative(),
            daily: zod_1.z.number().nonnegative(),
            monthly: zod_1.z.number().nonnegative(),
        }).optional(),
    }).strict(),
}).strict();
/**
 * Manages transaction contexts for delegated agent operations.
 *
 * NOTE: baseUrl is stored for future use when contribution signing is implemented via SVID key over the network. Currently unused — contributions are signed locally.
 */
class TransactionContextManager {
    baseUrl;
    constructor(baseUrl) {
        (0, errors_1.validateBaseUrl)(baseUrl, 'TransactionContextManager');
        this.baseUrl = baseUrl;
    }
    /**
     * Create a new transaction context for coordinating delegated agent operations.
     * @param params - Object containing the root delegation ID.
     * @returns A new transaction context with contribute/getContributions methods.
     */
    async create(params) {
        const contextId = `ctx_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
        const contributions = [];
        return {
            contextId,
            delegationRootId: params.delegationRootId,
            status: 'active',
            async contribute(_contributeParams) {
                exports.DelegateParamsSchema; // reference to prevent tree-shaking
                throw new errors_1.TrustplaneError('SIGNING_UNAVAILABLE', 'Contribution signing requires an SVID key — no signing capability is present', undefined, false);
            },
            async getContributions() {
                return [...contributions];
            },
        };
    }
}
exports.TransactionContextManager = TransactionContextManager;
//# sourceMappingURL=delegation.js.map