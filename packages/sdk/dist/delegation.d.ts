import { z } from 'zod';
import type { AgentCredential } from './identity';
export declare const DelegateParamsSchema: z.ZodObject<{
    to: z.ZodString;
    scopes: z.ZodArray<z.ZodString, "many">;
    constraints: z.ZodObject<{
        maxAmount: z.ZodObject<{
            value: z.ZodNumber;
            currency: z.ZodString;
        }, "strip", z.ZodTypeAny, {
            currency: string;
            value: number;
        }, {
            currency: string;
            value: number;
        }>;
        vendorAllowlist: z.ZodOptional<z.ZodArray<z.ZodString, "many">>;
        mccRestrictions: z.ZodOptional<z.ZodArray<z.ZodString, "many">>;
        velocityLimits: z.ZodOptional<z.ZodObject<{
            perTransaction: z.ZodNumber;
            daily: z.ZodNumber;
            monthly: z.ZodNumber;
        }, "strip", z.ZodTypeAny, {
            perTransaction: number;
            daily: number;
            monthly: number;
        }, {
            perTransaction: number;
            daily: number;
            monthly: number;
        }>>;
    }, "strict", z.ZodTypeAny, {
        maxAmount: {
            currency: string;
            value: number;
        };
        vendorAllowlist?: string[] | undefined;
        mccRestrictions?: string[] | undefined;
        velocityLimits?: {
            perTransaction: number;
            daily: number;
            monthly: number;
        } | undefined;
    }, {
        maxAmount: {
            currency: string;
            value: number;
        };
        vendorAllowlist?: string[] | undefined;
        mccRestrictions?: string[] | undefined;
        velocityLimits?: {
            perTransaction: number;
            daily: number;
            monthly: number;
        } | undefined;
    }>;
}, "strict", z.ZodTypeAny, {
    to: string;
    scopes: string[];
    constraints: {
        maxAmount: {
            currency: string;
            value: number;
        };
        vendorAllowlist?: string[] | undefined;
        mccRestrictions?: string[] | undefined;
        velocityLimits?: {
            perTransaction: number;
            daily: number;
            monthly: number;
        } | undefined;
    };
}, {
    to: string;
    scopes: string[];
    constraints: {
        maxAmount: {
            currency: string;
            value: number;
        };
        vendorAllowlist?: string[] | undefined;
        mccRestrictions?: string[] | undefined;
        velocityLimits?: {
            perTransaction: number;
            daily: number;
            monthly: number;
        } | undefined;
    };
}>;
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
export declare class TransactionContextManager {
    private baseUrl;
    constructor(baseUrl: string);
    /**
     * Create a new transaction context for coordinating delegated agent operations.
     * @param params - Object containing the root delegation ID.
     * @returns A new transaction context with contribute/getContributions methods.
     */
    create(params: {
        delegationRootId: string;
    }): Promise<TransactionContext>;
}
//# sourceMappingURL=delegation.d.ts.map