import { z } from 'zod';
import { AuditQuerySchema } from './schemas';
import type { AuditQuery } from './schemas';
import type { AgentCredential } from './identity';
export { AuditQuerySchema };
export type { AuditQuery };
/** Input type for query() — allows omitting fields that have Zod defaults. */
type AuditQueryInput = z.input<typeof AuditQuerySchema>;
/** A single record in the verifiable audit trail. */
export interface AuditRecord {
    /** Unique record identifier. */
    id: string;
    /** SHA-256 hash of this record's contents. */
    hash: string;
    /** Hash of the previous record in the chain. */
    prevHash: string;
    /** ISO-8601 timestamp when this record was created. */
    timestamp: string;
    /** Ordered list of agent SPIFFE IDs in the delegation chain. */
    delegationChain: string[];
    /** Raw transaction data associated with this record. */
    transaction: Record<string, unknown>;
    /** Signed contributions from agents involved in this transaction. */
    contributions: Array<{
        /** SPIFFE ID of the contributing agent. */
        agentSpiffeId: string;
        /** Type of contribution (e.g. discovery, negotiation, payment). */
        type: string;
        /** Contribution payload data. */
        payload: Record<string, unknown>;
        /** Base64-encoded signature over the contribution. */
        signature: string;
    }>;
}
/** Result of an audit trail query, including chain validation status. */
export interface AuditResult {
    /** Matching audit records. */
    records: AuditRecord[];
    /** Total number of records matching the query. */
    totalCount: number;
    /** Whether the hash chain is valid across all returned records. */
    chainValid: boolean;
    /** Merkle inclusion proof for the queried records, if requested. */
    merkleProof?: {
        root: string;
        path: Array<{
            hash: string;
            isLeft: boolean;
        }>;
    } | null;
    /** URL for independent third-party verification. */
    verificationUrl?: string | null;
}
/** Client for querying and verifying the Trustplane audit trail. */
export declare class AuditClient {
    private baseUrl;
    constructor(baseUrl: string);
    /**
     * Query the audit trail for transaction records.
     * @param params - Query filters (transaction ID, context ID, or time range).
     * @param credential - Optional agent credential for authenticated queries.
     * @returns Audit records with chain validation and optional Merkle proof.
     * @throws {TrustplaneError} If the query fails.
     * @throws {ServerError} If the response is malformed.
     */
    query(params: AuditQueryInput, credential?: AgentCredential): Promise<AuditResult>;
    /**
     * Verify a payment receipt against the audit trail.
     * @param receiptId - The receipt ID to verify.
     * @param credential - Optional agent credential for authenticated verification.
     * @returns True if the receipt is valid and verified.
     * @throws {TrustplaneError} If the receipt ID is missing or verification fails.
     */
    verifyReceipt(receiptId: string, credential?: AgentCredential): Promise<boolean>;
}
//# sourceMappingURL=audit.d.ts.map