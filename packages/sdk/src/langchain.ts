import { z } from 'zod';

// LangChain tool definitions for Trustplane
// These are structured tool definitions that LangChain's BaseTool can consume

export interface TrustplaneLangChainTool {
  name: string;
  description: string;
  schema: z.ZodTypeAny;
}

export const TrustplaneIdentifyTool: TrustplaneLangChainTool = {
  name: 'trustplane_identify',
  description: 'Provision a cryptographic agent credential with spending controls. Returns a SPIFFE ID, access token, and delegation chain.',
  schema: z.object({
    name: z.string().min(1).max(256).describe('Agent name'),
    scopes: z.array(z.string().min(1).max(128)).min(1).describe('Permission scopes'),
    max_amount: z.number().positive().describe('Maximum transaction amount'),
    currency: z.enum(['USD', 'EUR', 'GBP', 'USDC']).describe('Currency code'),
    vendor_allowlist: z.array(z.string().min(1).max(256)).optional().describe('Allowed vendor DIDs'),
  }),
};

export const TrustplanePayTool: TrustplaneLangChainTool = {
  name: 'trustplane_pay',
  description: 'Execute a compliant payment to a vendor. The system handles rail selection, authorization, and settlement automatically.',
  schema: z.object({
    to: z.string().regex(/^did:(webvh|web):.*$/).max(256).describe('Vendor DID'),
    // 6.6: Use strict string parsing instead of z.coerce.number() to prevent
    // type coercion attacks (scientific notation, locale strings, etc.)
    amount: z.string()
      .regex(/^\d+(\.\d{1,4})?$/, 'Amount must be a decimal string like "123.45"')
      .transform((v) => Number(v))
      .pipe(z.number().positive().finite().max(1_000_000_000))
      .describe('Payment amount as decimal string'),
    currency: z.enum(['USD', 'EUR', 'GBP', 'USDC']).describe('Currency'),
    reference_type: z.enum(['PURCHASE_ORDER', 'LICENSE_KEY', 'CONTRACT_REF', 'INVOICE_NUMBER']).optional(),
    reference_value: z.string().max(256).optional(),
    context_id: z.string().uuid().optional(),
  }),
};

export const TrustplaneAuditTool: TrustplaneLangChainTool = {
  name: 'trustplane_audit',
  description: 'Query the verifiable audit trail for transaction records with cryptographic proofs.',
  schema: z.object({
    transaction_id: z.string().uuid().optional(),
    context_id: z.string().uuid().optional(),
    from: z.string().datetime().optional(),
    to: z.string().datetime().optional(),
  }),
};

export const ALL_TOOLS = [TrustplaneIdentifyTool, TrustplanePayTool, TrustplaneAuditTool];
