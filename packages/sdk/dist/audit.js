"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuditClient = exports.AuditQuerySchema = void 0;
const errors_1 = require("./errors");
const schemas_1 = require("./schemas");
Object.defineProperty(exports, "AuditQuerySchema", { enumerable: true, get: function () { return schemas_1.AuditQuerySchema; } });
/** Client for querying and verifying the Trustplane audit trail. */
class AuditClient {
    baseUrl;
    constructor(baseUrl) {
        (0, errors_1.validateBaseUrl)(baseUrl, 'AuditClient');
        this.baseUrl = baseUrl;
    }
    /**
     * Query the audit trail for transaction records.
     * @param params - Query filters (transaction ID, context ID, or time range).
     * @param credential - Optional agent credential for authenticated queries.
     * @returns Audit records with chain validation and optional Merkle proof.
     * @throws {TrustplaneError} If the query fails.
     * @throws {ServerError} If the response is malformed.
     */
    async query(params, credential) {
        const validated = schemas_1.AuditQuerySchema.parse(params);
        const url = new URL(`${this.baseUrl}/v1/audit/query`);
        if (validated.transaction_id)
            url.searchParams.set('transaction_id', validated.transaction_id);
        if (validated.context_id)
            url.searchParams.set('context_id', validated.context_id);
        if (validated.from)
            url.searchParams.set('from', validated.from);
        if (validated.to)
            url.searchParams.set('to', validated.to);
        const headers = { 'Content-Type': 'application/json' };
        if (credential) {
            const proof = await credential.dpopManager.generateProof('GET', url.toString(), credential.accessToken);
            headers['Authorization'] = `DPoP ${credential.accessToken}`;
            headers['DPoP'] = proof;
        }
        const res = await fetch(url.toString(), {
            method: 'GET',
            headers,
        });
        if (!res.ok) {
            throw new errors_1.TrustplaneError('AUDIT_QUERY_FAILED', `Audit query failed: ${res.status}`);
        }
        const rawResult = await res.json();
        const parsed = schemas_1.AuditResponseSchema.safeParse(rawResult);
        if (!parsed.success) {
            throw new errors_1.ServerError(`Invalid audit response: ${parsed.error.message}`);
        }
        const result = parsed.data;
        return {
            records: result.records.map((r) => ({
                id: r.id,
                hash: r.hash,
                prevHash: r.prev_hash,
                timestamp: r.timestamp,
                delegationChain: r.delegation_chain,
                transaction: r.transaction,
                contributions: r.contributions.map((c) => ({
                    agentSpiffeId: c.agentSpiffeId,
                    type: c.type,
                    payload: c.payload,
                    signature: c.signature,
                })),
            })),
            totalCount: result.total_count,
            chainValid: result.chain_valid,
            merkleProof: result.merkle_proof
                ? {
                    root: result.merkle_proof.root,
                    path: result.merkle_proof.path.map((el) => {
                        if (typeof el.hash !== 'string' || typeof el.isLeft !== 'boolean') {
                            throw new errors_1.ServerError('Invalid merkle proof path element: missing hash or isLeft');
                        }
                        return { hash: el.hash, isLeft: el.isLeft };
                    }),
                }
                : null,
            verificationUrl: result.verification_url ?? null,
        };
    }
    /**
     * Verify a payment receipt against the audit trail.
     * @param receiptId - The receipt ID to verify.
     * @param credential - Optional agent credential for authenticated verification.
     * @returns True if the receipt is valid and verified.
     * @throws {TrustplaneError} If the receipt ID is missing or verification fails.
     */
    async verifyReceipt(receiptId, credential) {
        if (!receiptId) {
            throw new errors_1.TrustplaneError('INVALID_RECEIPT_ID', 'receiptId is required');
        }
        const url = `${this.baseUrl}/v1/audit/receipt/${encodeURIComponent(receiptId)}`;
        const headers = { 'Content-Type': 'application/json' };
        if (credential) {
            const proof = await credential.dpopManager.generateProof('GET', url, credential.accessToken);
            headers['Authorization'] = `DPoP ${credential.accessToken}`;
            headers['DPoP'] = proof;
        }
        const res = await fetch(url, {
            method: 'GET',
            headers,
        });
        if (!res.ok) {
            throw new errors_1.TrustplaneError('RECEIPT_VERIFY_FAILED', `Receipt verification failed: ${res.status}`);
        }
        const result = await res.json();
        return result.verified;
    }
}
exports.AuditClient = AuditClient;
//# sourceMappingURL=audit.js.map