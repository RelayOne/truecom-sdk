/**
 * @trustplane/sdk — Agentic Commerce Protocol (ACP) client
 *
 * Provides high-level functions for the OpenAI/Stripe ACP checkout flow:
 * - createCheckout(): start a new checkout session with a merchant
 * - completeCheckout(): finalize and pay for a checkout session
 * - cancelCheckout(): cancel an in-progress checkout session
 */

import { TrustplaneError, AuthError, ServerError, validateBaseUrl } from './errors.js';
import type { AgentCredential } from './identity.js';

export interface AcpCheckoutRequest {
  merchantUrl: string;
  items: Array<{ sku: string; quantity: number; price: number }>;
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

const VALID_ACP_STATUSES = new Set<string>(['created', 'updated', 'completed', 'cancelled']);

export class AcpClient {
  private baseUrl: string;

  constructor(baseUrl: string) {
    validateBaseUrl(baseUrl, 'AcpClient');
    this.baseUrl = baseUrl;
  }

  /**
   * Parse and validate a raw API response into a typed AcpCheckoutSession.
   * @param raw - The raw JSON response from the API.
   * @param context - A label for error messages (e.g. 'ACP checkout').
   * @returns A validated AcpCheckoutSession.
   * @throws {ServerError} If required fields are missing or invalid.
   */
  private parseAcpSession(raw: unknown, context: string): AcpCheckoutSession {
    if (!raw || typeof raw !== 'object') {
      throw new ServerError(`Invalid ${context} response: not an object`);
    }
    const data = raw as Record<string, unknown>;
    if (typeof data.session_id !== 'string') {
      throw new ServerError(`Invalid ${context} response: missing session_id`);
    }
    if (typeof data.status !== 'string' || !VALID_ACP_STATUSES.has(data.status)) {
      throw new ServerError(`Invalid ${context} response: missing or invalid status`);
    }
    if (data.merchant_url !== undefined && typeof data.merchant_url !== 'string') {
      throw new ServerError(`Invalid ${context} response: merchant_url must be a string`);
    }
    if (data.currency !== undefined && typeof data.currency !== 'string') {
      throw new ServerError(`Invalid ${context} response: currency must be a string`);
    }
    return {
      sessionId: data.session_id,
      merchantUrl: (data.merchant_url as string) ?? '',
      status: data.status as AcpCheckoutSession['status'],
      totalAmount: typeof data.total_amount === 'number' ? data.total_amount : 0,
      currency: (data.currency as string) ?? '',
      paymentToken: typeof data.payment_token === 'string' ? data.payment_token : undefined,
      createdAt: new Date(typeof data.created_at === 'string' ? data.created_at : new Date().toISOString()),
    };
  }

  /**
   * Start a new ACP checkout session with a merchant.
   * @param credential - The agent credential for DPoP authentication.
   * @param request - The checkout request containing merchant URL, items, and currency.
   * @returns The created checkout session.
   * @throws {AuthError} If the agent is not authorized.
   * @throws {ServerError} If the request fails or the response is invalid.
   */
  async createCheckout(
    credential: AgentCredential,
    request: AcpCheckoutRequest,
  ): Promise<AcpCheckoutSession> {
    const url = `${this.baseUrl}/v1/acp/checkout`;
    const proof = await credential.dpopManager.generateProof('POST', url, credential.accessToken);

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `DPoP ${credential.accessToken}`,
        'DPoP': proof,
      },
      body: JSON.stringify({
        merchant_url: request.merchantUrl,
        items: request.items,
        currency: request.currency,
        shipping_address: request.shippingAddress,
      }),
    });

    if (!res.ok) {
      if (res.status === 401) throw new AuthError('ACP checkout unauthorized');
      throw new ServerError(`ACP checkout failed: ${res.status}`);
    }

    const nonce = res.headers.get('dpop-nonce');
    if (nonce) {
      credential.dpopManager.handleNonceHeader(nonce, url);
    }

    const data = await res.json();
    return this.parseAcpSession(data, 'ACP checkout');
  }

  /**
   * Complete/finalize a checkout session and trigger payment.
   * @param credential - The agent credential for DPoP authentication.
   * @param sessionId - The session ID to complete.
   * @returns The completed checkout session with payment token.
   * @throws {ServerError} If the request fails or the response is invalid.
   */
  async completeCheckout(
    credential: AgentCredential,
    sessionId: string,
  ): Promise<AcpCheckoutSession> {
    const url = `${this.baseUrl}/v1/acp/checkout/${encodeURIComponent(sessionId)}/complete`;
    const proof = await credential.dpopManager.generateProof('POST', url, credential.accessToken);

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `DPoP ${credential.accessToken}`,
        'DPoP': proof,
      },
    });

    if (!res.ok) throw new ServerError(`ACP complete failed: ${res.status}`);

    const nonce = res.headers.get('dpop-nonce');
    if (nonce) {
      credential.dpopManager.handleNonceHeader(nonce, url);
    }

    const data = await res.json();
    return this.parseAcpSession(data, 'ACP complete');
  }

  /**
   * Cancel an in-progress checkout session.
   * @param credential - The agent credential for DPoP authentication.
   * @param sessionId - The session ID to cancel.
   * @throws {ServerError} If the cancellation fails.
   */
  async cancelCheckout(
    credential: AgentCredential,
    sessionId: string,
  ): Promise<void> {
    const url = `${this.baseUrl}/v1/acp/checkout/${encodeURIComponent(sessionId)}`;
    const proof = await credential.dpopManager.generateProof('DELETE', url, credential.accessToken);

    const res = await fetch(url, {
      method: 'DELETE',
      headers: {
        'Authorization': `DPoP ${credential.accessToken}`,
        'DPoP': proof,
      },
    });

    if (!res.ok) throw new ServerError(`ACP cancel failed: ${res.status}`);

    const nonce = res.headers.get('dpop-nonce');
    if (nonce) {
      credential.dpopManager.handleNonceHeader(nonce, url);
    }
  }
}
