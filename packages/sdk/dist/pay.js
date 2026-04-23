"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PaymentClient = exports.PaymentIntentSchema = void 0;
const errors_1 = require("./errors");
const schemas_1 = require("./schemas");
Object.defineProperty(exports, "PaymentIntentSchema", { enumerable: true, get: function () { return schemas_1.PaymentIntentSchema; } });
/** Client for executing compliant payments through the Trustplane payment gateway. */
class PaymentClient {
    baseUrl;
    constructor(baseUrl) {
        (0, errors_1.validateBaseUrl)(baseUrl, 'PaymentClient');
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
    async pay(credential, intent) {
        const validated = schemas_1.PaymentIntentSchema.parse(intent);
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
            if (status === 401)
                throw new errors_1.AuthError('Payment unauthorized');
            if (status === 403)
                throw new errors_1.PolicyDeniedError('Payment denied by policy', 'payment');
            if (status === 422) {
                const body = await res.json().catch(() => ({}));
                throw new errors_1.HitlRequiredError(body.escalation_id ?? 'unknown', 'Human approval required');
            }
            throw new errors_1.ServerError(`Payment failed: ${status}`);
        }
        const nonce = res.headers.get('dpop-nonce');
        if (nonce) {
            dpop.handleNonceHeader(nonce, url);
        }
        const rawResult = await res.json();
        if (!rawResult || typeof rawResult !== 'object') {
            throw new errors_1.ServerError('Invalid payment response: not an object');
        }
        const r = rawResult;
        // Validate required fields exist
        if (typeof r.authorization_token !== 'string') {
            throw new errors_1.ServerError('Invalid payment response: missing authorization_token');
        }
        if (!r.receipt || typeof r.receipt !== 'object') {
            throw new errors_1.ServerError('Invalid payment response: missing or invalid receipt');
        }
        const receipt = r.receipt;
        if (typeof receipt.receipt_id !== 'string') {
            throw new errors_1.ServerError('Invalid payment response: receipt missing receipt_id');
        }
        if (typeof receipt.intent_id !== 'string') {
            throw new errors_1.ServerError('Invalid payment response: receipt missing intent_id');
        }
        if (typeof receipt.authorization_token_hash !== 'string') {
            throw new errors_1.ServerError('Invalid payment response: receipt missing authorization_token_hash');
        }
        if (typeof receipt.amount !== 'string') {
            throw new errors_1.ServerError('Invalid payment response: receipt missing amount');
        }
        if (typeof receipt.currency !== 'string') {
            throw new errors_1.ServerError('Invalid payment response: receipt missing currency');
        }
        if (typeof receipt.vendor_did !== 'string') {
            throw new errors_1.ServerError('Invalid payment response: receipt missing vendor_did');
        }
        if (typeof receipt.agent_id !== 'string') {
            throw new errors_1.ServerError('Invalid payment response: receipt missing agent_id');
        }
        if (typeof receipt.timestamp !== 'string') {
            throw new errors_1.ServerError('Invalid payment response: receipt missing timestamp');
        }
        return {
            authorizationToken: r.authorization_token,
            receipt: receipt,
            settlementStatus: r.settlement_status ?? 'unknown',
            estimatedSettlement: r.estimated_settlement ?? '',
        };
    }
}
exports.PaymentClient = PaymentClient;
//# sourceMappingURL=pay.js.map