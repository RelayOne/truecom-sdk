/**
 * @trustplane/sdk — Agentic Commerce Protocol (ACP) client
 *
 * Provides high-level functions for the OpenAI/Stripe ACP checkout flow:
 * - createCheckout(): start a new checkout session with a merchant
 * - completeCheckout(): finalize and pay for a checkout session
 * - cancelCheckout(): cancel an in-progress checkout session
 */
import type { AgentCredential } from './identity.js';
export interface AcpCheckoutRequest {
    merchantUrl: string;
    items: Array<{
        sku: string;
        quantity: number;
        price: number;
    }>;
    currency: string;
    shippingAddress?: {
        line1: string;
        city: string;
        state: string;
        postalCode: string;
        country: string;
    };
}
export interface AcpCheckoutSession {
    sessionId: string;
    merchantUrl: string;
    status: 'created' | 'updated' | 'completed' | 'cancelled';
    totalAmount: number;
    currency: string;
    paymentToken?: string;
    createdAt: Date;
}
export declare class AcpClient {
    private baseUrl;
    constructor(baseUrl: string);
    /**
     * Parse and validate a raw API response into a typed AcpCheckoutSession.
     * @param raw - The raw JSON response from the API.
     * @param context - A label for error messages (e.g. 'ACP checkout').
     * @returns A validated AcpCheckoutSession.
     * @throws {ServerError} If required fields are missing or invalid.
     */
    private parseAcpSession;
    /**
     * Start a new ACP checkout session with a merchant.
     * @param credential - The agent credential for DPoP authentication.
     * @param request - The checkout request containing merchant URL, items, and currency.
     * @returns The created checkout session.
     * @throws {AuthError} If the agent is not authorized.
     * @throws {ServerError} If the request fails or the response is invalid.
     */
    createCheckout(credential: AgentCredential, request: AcpCheckoutRequest): Promise<AcpCheckoutSession>;
    /**
     * Complete/finalize a checkout session and trigger payment.
     * @param credential - The agent credential for DPoP authentication.
     * @param sessionId - The session ID to complete.
     * @returns The completed checkout session with payment token.
     * @throws {ServerError} If the request fails or the response is invalid.
     */
    completeCheckout(credential: AgentCredential, sessionId: string): Promise<AcpCheckoutSession>;
    /**
     * Cancel an in-progress checkout session.
     * @param credential - The agent credential for DPoP authentication.
     * @param sessionId - The session ID to cancel.
     * @throws {ServerError} If the cancellation fails.
     */
    cancelCheckout(credential: AgentCredential, sessionId: string): Promise<void>;
}
//# sourceMappingURL=acp.d.ts.map