import { PaymentIntentSchema } from './schemas';
import type { PaymentIntent } from './schemas';
import type { AgentCredential } from './identity';
export { PaymentIntentSchema };
export type { PaymentIntent };
/** Result returned after a successful payment authorization. */
export interface AuthorizationResult {
    /** Opaque JWT token authorizing the payment. */
    authorizationToken: string;
    /** Cryptographic receipt proving the authorization was granted. */
    receipt: {
        /** Unique identifier for this receipt. */
        receipt_id: string;
        /** Identifier of the payment intent this receipt covers. */
        intent_id: string;
        /** SHA-256 hash of the authorization token for verification. */
        authorization_token_hash: string;
        /** Authorized payment amount as a decimal string. */
        amount: string;
        /** ISO 4217 currency code. */
        currency: string;
        /** DID of the vendor receiving payment. */
        vendor_did: string;
        /** SPIFFE ID of the agent that initiated the payment. */
        agent_id: string;
        /** ISO-8601 timestamp when the receipt was created. */
        timestamp: string;
        /** Whether this receipt will be included in the next Merkle batch. */
        promise_of_batch_inclusion: boolean;
        /** Cryptographic signature over the receipt fields. */
        signature: string;
    };
    /** Current settlement status. */
    settlementStatus: string;
    /** ISO-8601 estimated settlement timestamp. */
    estimatedSettlement: string;
}
/** Client for executing compliant payments through the Trustplane payment gateway. */
export declare class PaymentClient {
    private baseUrl;
    constructor(baseUrl: string);
    /**
     * Execute a payment intent against the Trustplane gateway.
     * @param credential - Agent credential with DPoP-bound access token.
     * @param intent - Validated payment intent describing the transaction.
     * @returns Authorization result with receipt and settlement info.
     * @throws {AuthError} If the credential is invalid or expired.
     * @throws {PolicyDeniedError} If the payment violates policy constraints.
     * @throws {HitlRequiredError} If human approval is required.
     * @throws {ServerError} If the server returns an unexpected response.
     */
    pay(credential: AgentCredential, intent: PaymentIntent): Promise<AuthorizationResult>;
}
//# sourceMappingURL=pay.d.ts.map