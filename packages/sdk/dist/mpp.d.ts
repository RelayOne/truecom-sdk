/**
 * @trustplane/sdk — Machine Payments Protocol (MPP) client
 *
 * Provides high-level functions for HTTP 402-based payments:
 * - payMpp(): fetch resource, handle 402 challenge, pay, retry
 * - openMppSession(): start a streaming prepaid session
 * - closeMppSession(): settle and close a session
 */
import type { AgentCredential } from './identity.js';
export interface MppChallenge {
    paymentMethod: string;
    amount: number;
    currency: string;
    paymentTarget: string;
    sessionId?: string;
    resourceUrl: string;
    raw: Record<string, unknown>;
}
export interface MppPaymentResult {
    receiptToken: string;
    paymentMethod: string;
    railReference: string;
    resourceResponse?: unknown;
}
export interface MppSession {
    sessionId: string;
    serviceUrl: string;
    depositAmount: number;
    currency: string;
    balanceRemaining: number;
    createdAt: string;
    expiresAt?: string;
}
export declare class MppClient {
    private baseUrl;
    constructor(baseUrl: string);
    /**
     * Fetch a resource, handle 402 payment challenge, pay, and retry.
     * @param credential - Agent credential with DPoP-bound access token.
     * @param resourceUrl - URL of the resource that may require payment.
     * @returns Payment result with receipt token and resource response.
     * @throws {AuthError} If the credential is invalid or expired.
     * @throws {PolicyDeniedError} If the payment violates policy constraints.
     * @throws {VelocityExceededError} If rate or velocity limits are exceeded.
     * @throws {ServerError} If the resource fetch or payment fails.
     * @throws {TrustplaneError} If the 402 challenge is malformed or retry fails.
     */
    payMpp(credential: AgentCredential, resourceUrl: string): Promise<MppPaymentResult>;
    /**
     * Open an MPP streaming session (prepaid tab).
     * @param credential - Agent credential with DPoP-bound access token.
     * @param serviceUrl - URL of the service to open a session with.
     * @param depositAmount - Initial deposit amount for the session.
     * @param currency - ISO 4217 currency code.
     * @returns The created MPP session with balance info.
     * @throws {ServerError} If the session creation fails.
     */
    openMppSession(credential: AgentCredential, serviceUrl: string, depositAmount: number, currency: string): Promise<MppSession>;
    /**
     * Close an MPP streaming session and settle.
     * @param credential - Agent credential with DPoP-bound access token.
     * @param sessionId - ID of the session to close.
     * @returns Settlement result with final balance.
     * @throws {ServerError} If the session close fails.
     */
    closeMppSession(credential: AgentCredential, sessionId: string): Promise<{
        settled: boolean;
        finalBalance: number;
    }>;
}
//# sourceMappingURL=mpp.d.ts.map