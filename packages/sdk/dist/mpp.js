"use strict";
/**
 * @trustplane/sdk — Machine Payments Protocol (MPP) client
 *
 * Provides high-level functions for HTTP 402-based payments:
 * - payMpp(): fetch resource, handle 402 challenge, pay, retry
 * - openMppSession(): start a streaming prepaid session
 * - closeMppSession(): settle and close a session
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.MppClient = void 0;
const errors_js_1 = require("./errors.js");
class MppClient {
    baseUrl;
    constructor(baseUrl) {
        (0, errors_js_1.validateBaseUrl)(baseUrl, 'MppClient');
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
    async payMpp(credential, resourceUrl) {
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
            throw new errors_js_1.ServerError(`Resource fetch failed: ${res.status}`);
        }
        // Step 2: Parse 402 challenge
        const challengeBody = await res.json().catch(() => {
            throw new errors_js_1.TrustplaneError('MPP_CHALLENGE_PARSE_FAILED', 'Failed to parse 402 challenge');
        });
        const amount = Number(challengeBody.amount);
        if (!amount || amount <= 0) {
            throw new errors_js_1.TrustplaneError('MPP_INVALID_CHALLENGE', 'MPP 402 challenge missing or invalid amount');
        }
        const currency = String(challengeBody.currency);
        if (!currency) {
            throw new errors_js_1.TrustplaneError('MPP_INVALID_CHALLENGE', 'MPP 402 challenge missing currency');
        }
        const challenge = {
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
            if (status === 401)
                throw new errors_js_1.AuthError('MPP payment unauthorized');
            if (status === 403)
                throw new errors_js_1.PolicyDeniedError('MPP payment denied by policy', 'mpp_payment');
            if (status === 429)
                throw new errors_js_1.VelocityExceededError('MPP rate limited', undefined);
            throw new errors_js_1.ServerError(`MPP payment failed: ${status}`);
        }
        const payNonce = payRes.headers.get('dpop-nonce');
        if (payNonce) {
            credential.dpopManager.handleNonceHeader(payNonce, payUrl);
        }
        const payResult = await payRes.json();
        // Step 4: Retry with receipt
        const retryRes = await fetch(resourceUrl, {
            headers: {
                'X-Payment-Receipt': payResult.receipt_token,
                'X-Payment-Method': payResult.payment_method,
            },
        });
        if (!retryRes.ok) {
            throw new errors_js_1.TrustplaneError('MPP_RETRY_FAILED', `Resource retry failed after payment: ${retryRes.status}`);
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
    async openMppSession(credential, serviceUrl, depositAmount, currency) {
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
            throw new errors_js_1.ServerError(`MPP session open failed: ${res.status}`);
        }
        const nonce = res.headers.get('dpop-nonce');
        if (nonce) {
            credential.dpopManager.handleNonceHeader(nonce, url);
        }
        const session = await res.json();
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
    async closeMppSession(credential, sessionId) {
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
            throw new errors_js_1.ServerError(`MPP session close failed: ${res.status}`);
        }
        const closeNonce = res.headers.get('dpop-nonce');
        if (closeNonce) {
            credential.dpopManager.handleNonceHeader(closeNonce, url);
        }
        const result = await res.json();
        return {
            settled: typeof result.status === 'string' && result.status.toLowerCase() === 'settled',
            finalBalance: result.final_balance ?? 0,
        };
    }
}
exports.MppClient = MppClient;
//# sourceMappingURL=mpp.js.map