"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ALL_TOOLS = exports.TrustplaneAuditTool = exports.TrustplanePayTool = exports.TrustplaneIdentifyTool = void 0;
const zod_1 = require("zod");
exports.TrustplaneIdentifyTool = {
    name: 'trustplane_identify',
    description: 'Provision a cryptographic agent credential with spending controls. Returns a SPIFFE ID, access token, and delegation chain.',
    schema: zod_1.z.object({
        name: zod_1.z.string().min(1).max(256).describe('Agent name'),
        scopes: zod_1.z.array(zod_1.z.string().min(1).max(128)).min(1).describe('Permission scopes'),
        max_amount: zod_1.z.number().positive().describe('Maximum transaction amount'),
        currency: zod_1.z.enum(['USD', 'EUR', 'GBP', 'USDC']).describe('Currency code'),
        vendor_allowlist: zod_1.z.array(zod_1.z.string().min(1).max(256)).optional().describe('Allowed vendor DIDs'),
    }),
};
exports.TrustplanePayTool = {
    name: 'trustplane_pay',
    description: 'Execute a compliant payment to a vendor. The system handles rail selection, authorization, and settlement automatically.',
    schema: zod_1.z.object({
        to: zod_1.z.string().regex(/^did:(webvh|web):.*$/).max(256).describe('Vendor DID'),
        // 6.6: Use strict string parsing instead of z.coerce.number() to prevent
        // type coercion attacks (scientific notation, locale strings, etc.)
        amount: zod_1.z.string()
            .regex(/^\d+(\.\d{1,4})?$/, 'Amount must be a decimal string like "123.45"')
            .transform((v) => Number(v))
            .pipe(zod_1.z.number().positive().finite().max(1_000_000_000))
            .describe('Payment amount as decimal string'),
        currency: zod_1.z.enum(['USD', 'EUR', 'GBP', 'USDC']).describe('Currency'),
        reference_type: zod_1.z.enum(['PURCHASE_ORDER', 'LICENSE_KEY', 'CONTRACT_REF', 'INVOICE_NUMBER']).optional(),
        reference_value: zod_1.z.string().max(256).optional(),
        context_id: zod_1.z.string().uuid().optional(),
    }),
};
exports.TrustplaneAuditTool = {
    name: 'trustplane_audit',
    description: 'Query the verifiable audit trail for transaction records with cryptographic proofs.',
    schema: zod_1.z.object({
        transaction_id: zod_1.z.string().uuid().optional(),
        context_id: zod_1.z.string().uuid().optional(),
        from: zod_1.z.string().datetime().optional(),
        to: zod_1.z.string().datetime().optional(),
    }),
};
exports.ALL_TOOLS = [exports.TrustplaneIdentifyTool, exports.TrustplanePayTool, exports.TrustplaneAuditTool];
//# sourceMappingURL=langchain.js.map