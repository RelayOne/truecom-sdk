/**
 * @trustplane/sdk — Machine Payments Protocol (MPP) client
 *
 * Provides high-level functions for HTTP 402-based payments:
 * - payMpp(): fetch resource, handle 402 challenge, pay, retry
 * - openMppSession(): start a streaming prepaid session
 * - closeMppSession(): settle and close a session
 */

import { TrustplaneError, AuthError, PolicyDeniedError, VelocityExceededError, ServerError, validateBaseUrl } from './errors.js';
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

export class MppClient {
  private baseUrl: string;

  constructor(baseUrl: string) {
    validateBaseUrl(baseUrl, 'MppClient');
    this.baseUrl = baseUrl;
  }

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
  async payMpp(
    credential: AgentCredential,
    resourceUrl: string,
  ): Promise<MppPaymentResult> {
    // Step 1: Fetch the resource
    const res = await fetch(resourceUrl);

    if (res.status !== 402) {
      if (res.ok) {
        return {
          receiptToken: '',
          paymentMethod: 'none',
          railReference: 'no-payment-required',
          resourceResponse: await res.json().catch(() => null),
        };
      }
      throw new ServerError(`Resource fetch failed: ${res.status}`);
    }

    // Step 2: Parse 402 challenge
    const challengeBody = await res.json().catch(() => {
      throw new TrustplaneError('MPP_CHALLENGE_PARSE_FAILED', 'Failed to parse 402 challenge');
    }) as Record<string, unknown>;

    const amount = Number(challengeBody.amount);
    if (!amount || amount <= 0) {
      throw new TrustplaneError('MPP_INVALID_CHALLENGE', 'MPP 402 challenge missing or invalid amount');
    }

    const currency = String(challengeBody.currency);
    if (!currency) {
      throw new TrustplaneError('MPP_INVALID_CHALLENGE', 'MPP 402 challenge missing currency');
    }

    const challenge: MppChallenge = {
      paymentMethod: String(challengeBody.payment_method ?? challengeBody.type ?? 'stripe'),
      amount,
      currency,
      paymentTarget: String(challengeBody.payment_target ?? challengeBody.payment_intent ?? ''),
      sessionId: challengeBody.session_id != null ? String(challengeBody.session_id) : undefined,
      resourceUrl,
      raw: challengeBody,
    };

    // Step 3: Pay via TrustPlane backend
    const dpop = credential.dpopManager;
    const payUrl = `${this.baseUrl}/v1/mpp/pay`;
    const proof = await dpop.generateProof('POST', payUrl, credential.accessToken);

    const payRes = await fetch(payUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `DPoP ${credential.accessToken}`,
        'DPoP': proof,
      },
      body: JSON.stringify({
        challenge: challengeBody,
        resource_url: resourceUrl,
      }),
    });

    if (!payRes.ok) {
      const status = payRes.status;
      if (status === 401) throw new AuthError('MPP payment unauthorized');
      if (status === 403) throw new PolicyDeniedError('MPP payment denied by policy', 'mpp_payment');
      if (status === 429) throw new VelocityExceededError('MPP rate limited', undefined);
      throw new ServerError(`MPP payment failed: ${status}`);
    }

    const payNonce = payRes.headers.get('dpop-nonce');
    if (payNonce) {
      credential.dpopManager.handleNonceHeader(payNonce, payUrl);
    }

    const payResult = await payRes.json() as {
      receipt_token: string;
      payment_method: string;
      rail_reference: string;
    };

    // Step 4: Retry with receipt
    const retryRes = await fetch(resourceUrl, {
      headers: {
        'X-Payment-Receipt': payResult.receipt_token,
        'X-Payment-Method': payResult.payment_method,
      },
    });

    if (!retryRes.ok) {
      throw new TrustplaneError('MPP_RETRY_FAILED', `Resource retry failed after payment: ${retryRes.status}`);
    }

    return {
      receiptToken: payResult.receipt_token,
      paymentMethod: payResult.payment_method,
      railReference: payResult.rail_reference,
      resourceResponse: await retryRes.json().catch(() => null),
    };
  }

  /**
   * Open an MPP streaming session (prepaid tab).
   * @param credential - Agent credential with DPoP-bound access token.
   * @param serviceUrl - URL of the service to open a session with.
   * @param depositAmount - Initial deposit amount for the session.
   * @param currency - ISO 4217 currency code.
   * @returns The created MPP session with balance info.
   * @throws {ServerError} If the session creation fails.
   */
  async openMppSession(
    credential: AgentCredential,
    serviceUrl: string,
    depositAmount: number,
    currency: string,
  ): Promise<MppSession> {
    const dpop = credential.dpopManager;
    const url = `${this.baseUrl}/v1/mpp/sessions`;
    const proof = await dpop.generateProof('POST', url, credential.accessToken);

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `DPoP ${credential.accessToken}`,
        'DPoP': proof,
      },
      body: JSON.stringify({
        service_url: serviceUrl,
        deposit: depositAmount,
        currency,
      }),
    });

    if (!res.ok) {
      throw new ServerError(`MPP session open failed: ${res.status}`);
    }

    const nonce = res.headers.get('dpop-nonce');
    if (nonce) {
      credential.dpopManager.handleNonceHeader(nonce, url);
    }

    const session = await res.json() as {
      session_id: string;
      service_url: string;
      deposit_amount: number;
      currency: string;
      balance_remaining: number;
      created_at: string;
      expires_at?: string;
    };
    return {
      sessionId: session.session_id,
      serviceUrl: session.service_url,
      depositAmount: session.deposit_amount,
      currency: session.currency,
      balanceRemaining: session.balance_remaining,
      createdAt: session.created_at,
      expiresAt: session.expires_at,
    };
  }

  /**
   * Close an MPP streaming session and settle.
   * @param credential - Agent credential with DPoP-bound access token.
   * @param sessionId - ID of the session to close.
   * @returns Settlement result with final balance.
   * @throws {ServerError} If the session close fails.
   */
  async closeMppSession(
    credential: AgentCredential,
    sessionId: string,
  ): Promise<{ settled: boolean; finalBalance: number }> {
    const dpop = credential.dpopManager;
    const url = `${this.baseUrl}/v1/mpp/sessions/${encodeURIComponent(sessionId)}`;
    const proof = await dpop.generateProof('DELETE', url, credential.accessToken);

    const res = await fetch(url, {
      method: 'DELETE',
      headers: {
        'Authorization': `DPoP ${credential.accessToken}`,
        'DPoP': proof,
      },
    });

    if (!res.ok) {
      throw new ServerError(`MPP session close failed: ${res.status}`);
    }

    const closeNonce = res.headers.get('dpop-nonce');
    if (closeNonce) {
      credential.dpopManager.handleNonceHeader(closeNonce, url);
    }

    const result = await res.json() as {
      status: string;
      final_balance?: number;
    };
    return {
      settled: typeof result.status === 'string' && result.status.toLowerCase() === 'settled',
      finalBalance: result.final_balance ?? 0,
    };
  }
}
