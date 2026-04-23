import { TrustplaneError, AuthError, PolicyDeniedError, HitlRequiredError, ServerError, validateBaseUrl } from './errors';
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
export class PaymentClient {
  private baseUrl: string;

  constructor(baseUrl: string) {
    validateBaseUrl(baseUrl, 'PaymentClient');
    this.baseUrl = baseUrl;
  }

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
  async pay(
    credential: AgentCredential,
    intent: PaymentIntent,
  ): Promise<AuthorizationResult> {
    const validated = PaymentIntentSchema.parse(intent);
    const dpop = credential.dpopManager;
    const url = `${this.baseUrl}/v1/payments/intents`;
    const proof = await dpop.generateProof('POST', url, credential.accessToken);

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `DPoP ${credential.accessToken}`,
        'DPoP': proof,
      },
      body: JSON.stringify({
        to: validated.to,
        amount: String(validated.amount),
        currency: validated.currency,
        reference_type: validated.reference?.type,
        reference_value: validated.reference?.value,
        context_id: validated.context_id,
      }),
    });

    if (!res.ok) {
      const status = res.status;
      if (status === 401) throw new AuthError('Payment unauthorized');
      if (status === 403) throw new PolicyDeniedError('Payment denied by policy', 'payment');
      if (status === 422) {
        const body = await res.json().catch(() => ({})) as { escalation_id?: string };
        throw new HitlRequiredError(body.escalation_id ?? 'unknown', 'Human approval required');
      }
      throw new ServerError(`Payment failed: ${status}`);
    }

    const nonce = res.headers.get('dpop-nonce');
    if (nonce) {
      dpop.handleNonceHeader(nonce, url);
    }

    const rawResult = await res.json();
    if (!rawResult || typeof rawResult !== 'object') {
      throw new ServerError('Invalid payment response: not an object');
    }
    const r = rawResult as Record<string, unknown>;

    // Validate required fields exist
    if (typeof r.authorization_token !== 'string') {
      throw new ServerError('Invalid payment response: missing authorization_token');
    }
    if (!r.receipt || typeof r.receipt !== 'object') {
      throw new ServerError('Invalid payment response: missing or invalid receipt');
    }
    const receipt = r.receipt as Record<string, unknown>;
    if (typeof receipt.receipt_id !== 'string') {
      throw new ServerError('Invalid payment response: receipt missing receipt_id');
    }
    if (typeof receipt.intent_id !== 'string') {
      throw new ServerError('Invalid payment response: receipt missing intent_id');
    }
    if (typeof receipt.authorization_token_hash !== 'string') {
      throw new ServerError('Invalid payment response: receipt missing authorization_token_hash');
    }
    if (typeof receipt.amount !== 'string') {
      throw new ServerError('Invalid payment response: receipt missing amount');
    }
    if (typeof receipt.currency !== 'string') {
      throw new ServerError('Invalid payment response: receipt missing currency');
    }
    if (typeof receipt.vendor_did !== 'string') {
      throw new ServerError('Invalid payment response: receipt missing vendor_did');
    }
    if (typeof receipt.agent_id !== 'string') {
      throw new ServerError('Invalid payment response: receipt missing agent_id');
    }
    if (typeof receipt.timestamp !== 'string') {
      throw new ServerError('Invalid payment response: receipt missing timestamp');
    }

    return {
      authorizationToken: r.authorization_token as string,
      receipt: receipt as AuthorizationResult['receipt'],
      settlementStatus: (r.settlement_status as string) ?? 'unknown',
      estimatedSettlement: (r.estimated_settlement as string) ?? '',
    };
  }
}
