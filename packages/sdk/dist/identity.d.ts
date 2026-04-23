import { z } from 'zod';
import { DPoPManager } from './dpop';
/** Schema for a monetary amount with value and ISO 4217 currency code. */
export declare const MoneyAmountSchema: z.ZodObject<{
    value: z.ZodNumber;
    currency: z.ZodString;
}, "strip", z.ZodTypeAny, {
    currency: string;
    value: number;
}, {
    currency: string;
    value: number;
}>;
/** Schema for per-transaction, daily, and monthly spending velocity limits. */
export declare const VelocityLimitsSchema: z.ZodObject<{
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
}>;
/** Schema for agent provisioning constraints including spending limits and vendor allowlists. */
export declare const IdentifyConstraintsSchema: z.ZodEffects<z.ZodObject<{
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
    timeWindow: z.ZodOptional<z.ZodObject<{
        validFrom: z.ZodDate;
        validUntil: z.ZodDate;
    }, "strip", z.ZodTypeAny, {
        validFrom: Date;
        validUntil: Date;
    }, {
        validFrom: Date;
        validUntil: Date;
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
    timeWindow?: {
        validFrom: Date;
        validUntil: Date;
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
    timeWindow?: {
        validFrom: Date;
        validUntil: Date;
    } | undefined;
}>, {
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
    timeWindow?: {
        validFrom: Date;
        validUntil: Date;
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
    timeWindow?: {
        validFrom: Date;
        validUntil: Date;
    } | undefined;
}>;
export declare const IdentifyParamsSchema: z.ZodObject<{
    name: z.ZodString;
    scopes: z.ZodArray<z.ZodString, "many">;
    constraints: z.ZodEffects<z.ZodObject<{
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
        timeWindow: z.ZodOptional<z.ZodObject<{
            validFrom: z.ZodDate;
            validUntil: z.ZodDate;
        }, "strip", z.ZodTypeAny, {
            validFrom: Date;
            validUntil: Date;
        }, {
            validFrom: Date;
            validUntil: Date;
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
        timeWindow?: {
            validFrom: Date;
            validUntil: Date;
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
        timeWindow?: {
            validFrom: Date;
            validUntil: Date;
        } | undefined;
    }>, {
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
        timeWindow?: {
            validFrom: Date;
            validUntil: Date;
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
        timeWindow?: {
            validFrom: Date;
            validUntil: Date;
        } | undefined;
    }>;
    org_id: z.ZodOptional<z.ZodString>;
}, "strict", z.ZodTypeAny, {
    name: string;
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
        timeWindow?: {
            validFrom: Date;
            validUntil: Date;
        } | undefined;
    };
    org_id?: string | undefined;
}, {
    name: string;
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
        timeWindow?: {
            validFrom: Date;
            validUntil: Date;
        } | undefined;
    };
    org_id?: string | undefined;
}>;
export type IdentifyParams = z.infer<typeof IdentifyParamsSchema>;
export type IdentifyConstraints = z.infer<typeof IdentifyConstraintsSchema>;
/** Cryptographic credential returned after successful agent provisioning. */
export interface AgentCredential {
    /** SPIFFE ID uniquely identifying this agent. */
    spiffeId: string;
    /** DPoP-bound access token for authenticated API calls. */
    accessToken: string;
    /** DPoP proof manager bound to this credential's key pair. */
    dpopManager: DPoPManager;
    /** Delegation chain metadata linking this agent to its root authority. */
    delegationChain: {
        /** Root delegation ID in the chain. */
        rootId: string;
        /** Depth of this agent in the delegation hierarchy. */
        depth: number;
    };
    /** Trust tier (1 = highest, 3 = lowest) assigned by the platform. */
    tier: 1 | 2 | 3;
    /** Timestamp when this credential expires. */
    expiresAt: Date;
    /** Delegate to a sub-agent with reduced scope. */
    delegate(params: {
        to: string;
        scopes: string[];
        constraints: IdentifyConstraints;
    }): Promise<AgentCredential>;
}
/** Configuration for initializing a TrustplaneClient instance. */
export interface TrustplaneConfig {
    /** API key used to authenticate with the Trustplane gateway. */
    apiKey: string;
    /** Base URL of the Trustplane API (default: https://api.trustplane.io). */
    baseUrl?: string;
    /** Deployment environment; determines DPoP key storage strategy. */
    environment?: 'cloud' | 'airgapped';
    /** Organization ID to scope all operations to. */
    orgId?: string;
}
/** Main SDK entry point for provisioning agent credentials via the Trustplane identity API. */
export declare class TrustplaneClient {
    private config;
    private orgId;
    /** Stored Promise for DPoP initialization — assigned synchronously before the first await
     * so concurrent callers all await the same Promise and only one key pair is created. */
    private dpopManagerPromise;
    constructor(config: TrustplaneConfig);
    /**
     * Returns the DPoPManager for this client, creating it exactly once.
     * The Promise is assigned synchronously before any await, so concurrent
     * callers all await the same Promise — preventing double-init races.
     */
    private getDPoPManager;
    /** Returns the configured Trustplane API base URL. */
    get baseUrl(): string;
    /** Returns the agent namespace with the identify method for provisioning credentials. */
    get agent(): {
        identify: (params: IdentifyParams) => Promise<AgentCredential>;
    };
    private identify;
}
//# sourceMappingURL=identity.d.ts.map