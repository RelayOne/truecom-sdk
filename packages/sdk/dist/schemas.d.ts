/**
 * Comprehensive input validation pipeline for the Trustplane SDK.
 *
 * This module provides:
 * - sanitizeForLogging(): redacts sensitive fields before logging
 * - validateNoPrototypePollution(): blocks __proto__/constructor/prototype injection
 * - Max-length constraints on every string field across all schemas
 * - Re-exports of core Zod schemas with security hardening
 *
 * Threat model #20: input validation is the primary defense against prompt injection
 * reaching the payment system. Every field is constrained to a specific type, format,
 * and length. Zod .strict() ensures no extra fields are smuggled through.
 */
import { z } from 'zod';
/** Maximum field lengths for schema validation. These limits prevent resource exhaustion and are aligned with database column sizes. All values are in characters, not bytes. */
export declare const MAX_LENGTHS: {
    readonly apiEndpoint: 2048;
    readonly spiffeId: 512;
    readonly to: 256;
    readonly agentName: 256;
    readonly organizationId: 128;
    readonly referenceValue: 256;
    readonly idempotencyKey: 36;
    readonly contextId: 36;
    readonly transactionId: 36;
    readonly currency: 3;
    readonly framework: 32;
    readonly genericField: 4096;
};
/**
 * Recursively traverses an object and replaces values for keys matching
 * sensitive patterns with "[REDACTED]". Safe for logging and debug output.
 *
 * Never log raw request or response bodies — always pass through this first.
 */
export declare function sanitizeForLogging(input: unknown): string;
/**
 * Checks for prototype pollution keys (__proto__, constructor, prototype)
 * at any depth in a parsed JSON object.
 *
 * MUST be called on any externally-sourced JSON before processing — i.e.,
 * on every JSON.parse() result from network responses, webhook bodies,
 * inter-agent messages, or any other untrusted input — before passing the
 * value to Zod validation or any business logic.
 *
 * Returns true if the object is safe (no pollution detected).
 * Returns false if pollution keys are found OR if the object exceeds the
 * maximum allowed depth (treats excessive depth as a rejection, not a pass).
 */
export declare function validateNoPrototypePollution(obj: unknown, depth?: number): boolean;
/**
 * SDK configuration schema with strict validation.
 */
export declare const TrustplaneConfigSchema: z.ZodObject<{
    apiEndpoint: z.ZodDefault<z.ZodString>;
    spiffeId: z.ZodString;
    framework: z.ZodDefault<z.ZodEnum<["mcp", "langchain", "a2a", "autogen", "crewai", "elizaos", "bedrock", "direct"]>>;
    timeout: z.ZodDefault<z.ZodNumber>;
}, "strict", z.ZodTypeAny, {
    framework: "mcp" | "langchain" | "a2a" | "autogen" | "crewai" | "elizaos" | "bedrock" | "direct";
    apiEndpoint: string;
    spiffeId: string;
    timeout: number;
}, {
    spiffeId: string;
    framework?: "mcp" | "langchain" | "a2a" | "autogen" | "crewai" | "elizaos" | "bedrock" | "direct" | undefined;
    apiEndpoint?: string | undefined;
    timeout?: number | undefined;
}>;
export type TrustplaneConfig = z.infer<typeof TrustplaneConfigSchema>;
/**
 * Payment intent schema with strict validation and max-length on all strings.
 */
export declare const PaymentIntentSchema: z.ZodObject<{
    to: z.ZodString;
    amount: z.ZodUnion<[z.ZodNumber, z.ZodString]>;
    currency: z.ZodPipeline<z.ZodEffects<z.ZodString, string, string>, z.ZodEnum<["USD", "EUR", "GBP", "USDC"]>>;
    reference: z.ZodOptional<z.ZodObject<{
        type: z.ZodEnum<["PURCHASE_ORDER", "LICENSE_KEY", "CONTRACT_REF", "INVOICE_NUMBER"]>;
        value: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        type: "PURCHASE_ORDER" | "LICENSE_KEY" | "CONTRACT_REF" | "INVOICE_NUMBER";
        value: string;
    }, {
        type: "PURCHASE_ORDER" | "LICENSE_KEY" | "CONTRACT_REF" | "INVOICE_NUMBER";
        value: string;
    }>>;
    context_id: z.ZodOptional<z.ZodString>;
    idempotency_key: z.ZodString;
}, "strict", z.ZodTypeAny, {
    amount: string | number;
    currency: "USD" | "EUR" | "GBP" | "USDC";
    to: string;
    idempotency_key: string;
    reference?: {
        type: "PURCHASE_ORDER" | "LICENSE_KEY" | "CONTRACT_REF" | "INVOICE_NUMBER";
        value: string;
    } | undefined;
    context_id?: string | undefined;
}, {
    amount: string | number;
    currency: string;
    to: string;
    idempotency_key: string;
    reference?: {
        type: "PURCHASE_ORDER" | "LICENSE_KEY" | "CONTRACT_REF" | "INVOICE_NUMBER";
        value: string;
    } | undefined;
    context_id?: string | undefined;
}>;
export type PaymentIntent = z.infer<typeof PaymentIntentSchema>;
/**
 * Audit query schema requiring at least one filter criterion.
 */
export declare const AuditQuerySchema: z.ZodEffects<z.ZodEffects<z.ZodObject<{
    transaction_id: z.ZodOptional<z.ZodString>;
    context_id: z.ZodOptional<z.ZodString>;
    from: z.ZodOptional<z.ZodString>;
    to: z.ZodOptional<z.ZodString>;
    include_receipt: z.ZodDefault<z.ZodBoolean>;
    include_merkle_proof: z.ZodDefault<z.ZodBoolean>;
    format: z.ZodDefault<z.ZodEnum<["json", "spdx", "cyclonedx"]>>;
}, "strict", z.ZodTypeAny, {
    include_receipt: boolean;
    include_merkle_proof: boolean;
    format: "json" | "spdx" | "cyclonedx";
    to?: string | undefined;
    context_id?: string | undefined;
    transaction_id?: string | undefined;
    from?: string | undefined;
}, {
    to?: string | undefined;
    context_id?: string | undefined;
    transaction_id?: string | undefined;
    from?: string | undefined;
    include_receipt?: boolean | undefined;
    include_merkle_proof?: boolean | undefined;
    format?: "json" | "spdx" | "cyclonedx" | undefined;
}>, {
    include_receipt: boolean;
    include_merkle_proof: boolean;
    format: "json" | "spdx" | "cyclonedx";
    to?: string | undefined;
    context_id?: string | undefined;
    transaction_id?: string | undefined;
    from?: string | undefined;
}, {
    to?: string | undefined;
    context_id?: string | undefined;
    transaction_id?: string | undefined;
    from?: string | undefined;
    include_receipt?: boolean | undefined;
    include_merkle_proof?: boolean | undefined;
    format?: "json" | "spdx" | "cyclonedx" | undefined;
}>, {
    include_receipt: boolean;
    include_merkle_proof: boolean;
    format: "json" | "spdx" | "cyclonedx";
    to?: string | undefined;
    context_id?: string | undefined;
    transaction_id?: string | undefined;
    from?: string | undefined;
}, {
    to?: string | undefined;
    context_id?: string | undefined;
    transaction_id?: string | undefined;
    from?: string | undefined;
    include_receipt?: boolean | undefined;
    include_merkle_proof?: boolean | undefined;
    format?: "json" | "spdx" | "cyclonedx" | undefined;
}>;
export type AuditQuery = z.infer<typeof AuditQuerySchema>;
/**
 * Identity provision schema with strict validation.
 */
export declare const IdentityProvisionSchema: z.ZodObject<{
    organization_id: z.ZodString;
    agent_name: z.ZodString;
    delegation_chain: z.ZodString;
    rar_constraints: z.ZodObject<{
        max_amount: z.ZodNumber;
        currency: z.ZodPipeline<z.ZodEffects<z.ZodString, string, string>, z.ZodEnum<["USD", "EUR", "GBP", "USDC"]>>;
        vendor_allowlist: z.ZodOptional<z.ZodArray<z.ZodString, "many">>;
        mcc_codes: z.ZodOptional<z.ZodArray<z.ZodNumber, "many">>;
    }, "strict", z.ZodTypeAny, {
        currency: "USD" | "EUR" | "GBP" | "USDC";
        max_amount: number;
        vendor_allowlist?: string[] | undefined;
        mcc_codes?: number[] | undefined;
    }, {
        currency: string;
        max_amount: number;
        vendor_allowlist?: string[] | undefined;
        mcc_codes?: number[] | undefined;
    }>;
}, "strict", z.ZodTypeAny, {
    organization_id: string;
    agent_name: string;
    delegation_chain: string;
    rar_constraints: {
        currency: "USD" | "EUR" | "GBP" | "USDC";
        max_amount: number;
        vendor_allowlist?: string[] | undefined;
        mcc_codes?: number[] | undefined;
    };
}, {
    organization_id: string;
    agent_name: string;
    delegation_chain: string;
    rar_constraints: {
        currency: string;
        max_amount: number;
        vendor_allowlist?: string[] | undefined;
        mcc_codes?: number[] | undefined;
    };
}>;
export type IdentityProvision = z.infer<typeof IdentityProvisionSchema>;
export declare const IdentityResponseSchema: z.ZodObject<{
    spiffe_id: z.ZodString;
    access_token: z.ZodString;
    delegation_chain: z.ZodObject<{
        root: z.ZodOptional<z.ZodString>;
        rootId: z.ZodOptional<z.ZodString>;
        depth: z.ZodNumber;
        scopes: z.ZodOptional<z.ZodArray<z.ZodString, "many">>;
        constraints: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    }, "strip", z.ZodTypeAny, {
        depth: number;
        root?: string | undefined;
        rootId?: string | undefined;
        scopes?: string[] | undefined;
        constraints?: Record<string, unknown> | undefined;
    }, {
        depth: number;
        root?: string | undefined;
        rootId?: string | undefined;
        scopes?: string[] | undefined;
        constraints?: Record<string, unknown> | undefined;
    }>;
    trust_tier: z.ZodNumber;
    expires_at: z.ZodString;
}, "strip", z.ZodTypeAny, {
    delegation_chain: {
        depth: number;
        root?: string | undefined;
        rootId?: string | undefined;
        scopes?: string[] | undefined;
        constraints?: Record<string, unknown> | undefined;
    };
    spiffe_id: string;
    access_token: string;
    trust_tier: number;
    expires_at: string;
}, {
    delegation_chain: {
        depth: number;
        root?: string | undefined;
        rootId?: string | undefined;
        scopes?: string[] | undefined;
        constraints?: Record<string, unknown> | undefined;
    };
    spiffe_id: string;
    access_token: string;
    trust_tier: number;
    expires_at: string;
}>;
export declare const PaymentResponseSchema: z.ZodObject<{
    authorization_token: z.ZodString;
    receipt: z.ZodObject<{
        id: z.ZodString;
        hash: z.ZodString;
        timestamp: z.ZodString;
        batch_promise: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        id: string;
        hash: string;
        timestamp: string;
        batch_promise?: string | undefined;
    }, {
        id: string;
        hash: string;
        timestamp: string;
        batch_promise?: string | undefined;
    }>;
    settlement_status: z.ZodEnum<["pending", "settled", "failed"]>;
    estimated_settlement: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    authorization_token: string;
    receipt: {
        id: string;
        hash: string;
        timestamp: string;
        batch_promise?: string | undefined;
    };
    settlement_status: "pending" | "settled" | "failed";
    estimated_settlement?: string | undefined;
}, {
    authorization_token: string;
    receipt: {
        id: string;
        hash: string;
        timestamp: string;
        batch_promise?: string | undefined;
    };
    settlement_status: "pending" | "settled" | "failed";
    estimated_settlement?: string | undefined;
}>;
export declare const AuditResponseSchema: z.ZodObject<{
    records: z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        hash: z.ZodString;
        prev_hash: z.ZodString;
        timestamp: z.ZodString;
        delegation_chain: z.ZodArray<z.ZodString, "many">;
        transaction: z.ZodRecord<z.ZodString, z.ZodUnknown>;
        contributions: z.ZodArray<z.ZodObject<{
            agentSpiffeId: z.ZodString;
            type: z.ZodString;
            payload: z.ZodRecord<z.ZodString, z.ZodUnknown>;
            signature: z.ZodString;
        }, "strip", z.ZodTypeAny, {
            type: string;
            agentSpiffeId: string;
            payload: Record<string, unknown>;
            signature: string;
        }, {
            type: string;
            agentSpiffeId: string;
            payload: Record<string, unknown>;
            signature: string;
        }>, "many">;
    }, "strip", z.ZodTypeAny, {
        delegation_chain: string[];
        id: string;
        hash: string;
        timestamp: string;
        prev_hash: string;
        transaction: Record<string, unknown>;
        contributions: {
            type: string;
            agentSpiffeId: string;
            payload: Record<string, unknown>;
            signature: string;
        }[];
    }, {
        delegation_chain: string[];
        id: string;
        hash: string;
        timestamp: string;
        prev_hash: string;
        transaction: Record<string, unknown>;
        contributions: {
            type: string;
            agentSpiffeId: string;
            payload: Record<string, unknown>;
            signature: string;
        }[];
    }>, "many">;
    total_count: z.ZodNumber;
    chain_valid: z.ZodBoolean;
    merkle_proof: z.ZodOptional<z.ZodNullable<z.ZodObject<{
        root: z.ZodString;
        path: z.ZodArray<z.ZodUnknown, "many">;
    }, "strip", z.ZodTypeAny, {
        path: unknown[];
        root: string;
    }, {
        path: unknown[];
        root: string;
    }>>>;
    verification_url: z.ZodOptional<z.ZodNullable<z.ZodString>>;
}, "strip", z.ZodTypeAny, {
    records: {
        delegation_chain: string[];
        id: string;
        hash: string;
        timestamp: string;
        prev_hash: string;
        transaction: Record<string, unknown>;
        contributions: {
            type: string;
            agentSpiffeId: string;
            payload: Record<string, unknown>;
            signature: string;
        }[];
    }[];
    total_count: number;
    chain_valid: boolean;
    merkle_proof?: {
        path: unknown[];
        root: string;
    } | null | undefined;
    verification_url?: string | null | undefined;
}, {
    records: {
        delegation_chain: string[];
        id: string;
        hash: string;
        timestamp: string;
        prev_hash: string;
        transaction: Record<string, unknown>;
        contributions: {
            type: string;
            agentSpiffeId: string;
            payload: Record<string, unknown>;
            signature: string;
        }[];
    }[];
    total_count: number;
    chain_valid: boolean;
    merkle_proof?: {
        path: unknown[];
        root: string;
    } | null | undefined;
    verification_url?: string | null | undefined;
}>;
//# sourceMappingURL=schemas.d.ts.map