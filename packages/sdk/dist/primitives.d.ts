import { z } from 'zod';
export declare const DiscoverySpecSchema: z.ZodObject<{
    capability: z.ZodString;
    minTrust: z.ZodOptional<z.ZodNumber>;
    maxPriceCents: z.ZodOptional<z.ZodNumber>;
    requireFrameworks: z.ZodOptional<z.ZodArray<z.ZodString, "many">>;
    sovereigntyRequired: z.ZodOptional<z.ZodBoolean>;
    tags: z.ZodOptional<z.ZodArray<z.ZodString, "many">>;
    limit: z.ZodDefault<z.ZodNumber>;
}, "strip", z.ZodTypeAny, {
    capability: string;
    limit: number;
    minTrust?: number | undefined;
    maxPriceCents?: number | undefined;
    requireFrameworks?: string[] | undefined;
    sovereigntyRequired?: boolean | undefined;
    tags?: string[] | undefined;
}, {
    capability: string;
    minTrust?: number | undefined;
    maxPriceCents?: number | undefined;
    requireFrameworks?: string[] | undefined;
    sovereigntyRequired?: boolean | undefined;
    tags?: string[] | undefined;
    limit?: number | undefined;
}>;
export type DiscoverySpec = z.infer<typeof DiscoverySpecSchema>;
export declare const HireParamsSchema: z.ZodObject<{
    provider: z.ZodString;
    task: z.ZodUnknown;
    maxCost: z.ZodObject<{
        value: z.ZodString;
        currency: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        currency: string;
        value: string;
    }, {
        currency: string;
        value: string;
    }>;
    payFrom: z.ZodUnion<[z.ZodLiteral<"balance">, z.ZodLiteral<"credit">, z.ZodObject<{
        rail: z.ZodEnum<["x402", "stripe"]>;
        wallet: z.ZodOptional<z.ZodString>;
        paymentMethodId: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        rail: "stripe" | "x402";
        wallet?: string | undefined;
        paymentMethodId?: string | undefined;
    }, {
        rail: "stripe" | "x402";
        wallet?: string | undefined;
        paymentMethodId?: string | undefined;
    }>]>;
    verification: z.ZodDefault<z.ZodEnum<["auto", "manual", "skip"]>>;
    idempotencyKey: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    provider: string;
    maxCost: {
        currency: string;
        value: string;
    };
    payFrom: "balance" | "credit" | {
        rail: "stripe" | "x402";
        wallet?: string | undefined;
        paymentMethodId?: string | undefined;
    };
    verification: "auto" | "manual" | "skip";
    task?: unknown;
    idempotencyKey?: string | undefined;
}, {
    provider: string;
    maxCost: {
        currency: string;
        value: string;
    };
    payFrom: "balance" | "credit" | {
        rail: "stripe" | "x402";
        wallet?: string | undefined;
        paymentMethodId?: string | undefined;
    };
    task?: unknown;
    verification?: "auto" | "manual" | "skip" | undefined;
    idempotencyKey?: string | undefined;
}>;
export type HireParams = z.infer<typeof HireParamsSchema>;
export declare const VerifyOutputParamsSchema: z.ZodObject<{
    contractId: z.ZodString;
    tier: z.ZodDefault<z.ZodEnum<["optimistic", "challenged", "arbitration"]>>;
    output: z.ZodUnknown;
}, "strip", z.ZodTypeAny, {
    tier: "optimistic" | "challenged" | "arbitration";
    contractId: string;
    output?: unknown;
}, {
    contractId: string;
    tier?: "optimistic" | "challenged" | "arbitration" | undefined;
    output?: unknown;
}>;
export type VerifyOutputParams = z.infer<typeof VerifyOutputParamsSchema>;
export declare const SettleParamsSchema: z.ZodObject<{
    contractId: z.ZodString;
    idempotencyKey: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    contractId: string;
    idempotencyKey?: string | undefined;
}, {
    contractId: string;
    idempotencyKey?: string | undefined;
}>;
export type SettleParams = z.infer<typeof SettleParamsSchema>;
export declare const DisputeParamsSchema: z.ZodObject<{
    contractId: z.ZodString;
    code: z.ZodEnum<["quality_shortfall", "non_delivery", "partial_delivery", "spec_mismatch", "late_delivery", "unauthorized_charge", "fraud", "pii_violation", "capability_misrepresentation", "policy_violation", "duplicate_charge", "wrong_counterparty", "other"]>;
    evidence: z.ZodString;
}, "strip", z.ZodTypeAny, {
    code: "quality_shortfall" | "non_delivery" | "partial_delivery" | "spec_mismatch" | "late_delivery" | "unauthorized_charge" | "fraud" | "pii_violation" | "capability_misrepresentation" | "policy_violation" | "duplicate_charge" | "wrong_counterparty" | "other";
    contractId: string;
    evidence: string;
}, {
    code: "quality_shortfall" | "non_delivery" | "partial_delivery" | "spec_mismatch" | "late_delivery" | "unauthorized_charge" | "fraud" | "pii_violation" | "capability_misrepresentation" | "policy_violation" | "duplicate_charge" | "wrong_counterparty" | "other";
    contractId: string;
    evidence: string;
}>;
export type DisputeParams = z.infer<typeof DisputeParamsSchema>;
export declare const WrapParamsSchema: z.ZodObject<{
    rail: z.ZodEnum<["x402", "stripe", "ap2", "tap", "mpp", "acp"]>;
    endpoint: z.ZodString;
    payment: z.ZodObject<{
        amount: z.ZodString;
        currency: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        amount: string;
        currency: string;
    }, {
        amount: string;
        currency: string;
    }>;
    body: z.ZodOptional<z.ZodUnknown>;
    headers: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodString>>;
    method: z.ZodDefault<z.ZodEnum<["GET", "POST", "PUT", "DELETE", "PATCH"]>>;
}, "strip", z.ZodTypeAny, {
    payment: {
        amount: string;
        currency: string;
    };
    method: "GET" | "POST" | "PUT" | "DELETE" | "PATCH";
    rail: "ap2" | "stripe" | "x402" | "tap" | "mpp" | "acp";
    endpoint: string;
    headers?: Record<string, string> | undefined;
    body?: unknown;
}, {
    payment: {
        amount: string;
        currency: string;
    };
    rail: "ap2" | "stripe" | "x402" | "tap" | "mpp" | "acp";
    endpoint: string;
    method?: "GET" | "POST" | "PUT" | "DELETE" | "PATCH" | undefined;
    headers?: Record<string, string> | undefined;
    body?: unknown;
}>;
export type WrapParams = z.infer<typeof WrapParamsSchema>;
export interface Provider {
    did: string;
    trustScore: number;
    registryTier: string;
    capabilities: string[];
    pricing?: {
        type: string;
        perCallCents?: number;
        currency: string;
    };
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
    checks: Array<{
        name: string;
        passed: boolean;
        score?: number;
        details?: string;
    }>;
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
export interface PrimitivesConfig {
    baseUrl: string;
    apiKey: string;
}
export declare class PrimitivesClient {
    private config;
    constructor(config: PrimitivesConfig);
    find(spec: DiscoverySpec): Promise<Provider[]>;
    hire(params: HireParams): Promise<HireResult>;
    pay(contractId: string): Promise<{
        authorizationToken: string;
    }>;
    verifyOutput(contractId: string, output: unknown, opts?: {
        tier?: 'optimistic' | 'challenged' | 'arbitration';
    }): Promise<VerificationResult>;
    settle(contractId: string, opts?: {
        idempotencyKey?: string;
    }): Promise<SettleTicket>;
    dispute(contractId: string, params: {
        code: string;
        evidence: string;
    }): Promise<DisputeHandle>;
    wrap(params: WrapParams): Promise<WrapResult>;
    fetch(url: string, opts?: {
        maxPaymentCents?: number;
    }): Promise<{
        fetchId: string;
        status: string;
    }>;
}
//# sourceMappingURL=primitives.d.ts.map