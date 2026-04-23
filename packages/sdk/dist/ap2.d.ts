/**
 * @trustplane/sdk — Google Agent Payments Protocol (AP2) client
 *
 * Provides cryptographic payment mandate management per the AP2 spec:
 * - issueMandate(): create a scoped, time-limited payment mandate
 * - verifyMandate(): verify a mandate's cryptographic signature
 */
import type { AgentCredential } from './identity.js';
export interface PaymentMandate {
    mandateId: string;
    agentDid: string;
    vendorDid: string;
    maxAmount: number;
    currency: string;
    scope: string;
    signature: string;
    issuedAt: Date;
    expiresAt: Date;
}
export declare class Ap2Client {
    private baseUrl;
    constructor(baseUrl: string);
    /** Issue a cryptographic payment mandate per AP2 spec. */
    issueMandate(credential: AgentCredential, params: {
        vendorDid: string;
        maxAmount: number;
        currency: string;
        scope: string;
        ttlSecs?: number;
    }): Promise<PaymentMandate>;
    /** Verify a mandate's cryptographic signature. */
    verifyMandate(mandateId: string): Promise<{
        valid: boolean;
        expired: boolean;
    }>;
}
//# sourceMappingURL=ap2.d.ts.map