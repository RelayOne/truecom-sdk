import { z } from 'zod';
import { TrustplaneError, ServerError, validateBaseUrl } from './errors';
import { AuditQuerySchema, AuditResponseSchema } from './schemas';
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
  merkleProof?: { root: string; path: Array<{ hash: string; isLeft: boolean }> } | null;
  /** URL for independent third-party verification. */
  verificationUrl?: string | null;
}

/** Client for querying and verifying the Trustplane audit trail. */
export class AuditClient {
  private baseUrl: string;

  constructor(baseUrl: string) {
    validateBaseUrl(baseUrl, 'AuditClient');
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
  async query(params: AuditQueryInput, credential?: AgentCredential): Promise<AuditResult> {
    const validated = AuditQuerySchema.parse(params);
    const url = new URL(`${this.baseUrl}/v1/audit/query`);
    if (validated.transaction_id) url.searchParams.set('transaction_id', validated.transaction_id);
    if (validated.context_id) url.searchParams.set('context_id', validated.context_id);
    if (validated.from) url.searchParams.set('from', validated.from);
    if (validated.to) url.searchParams.set('to', validated.to);

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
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
      throw new TrustplaneError('AUDIT_QUERY_FAILED', `Audit query failed: ${res.status}`);
    }

    const rawResult = await res.json();
    const parsed = AuditResponseSchema.safeParse(rawResult);
    if (!parsed.success) {
      throw new ServerError(`Invalid audit response: ${parsed.error.message}`);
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
          agentSpiffeId: c.agent_spiffe_id,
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
            path: (result.merkle_proof.path as Array<Record<string, unknown>>).map((el) => {
              if (typeof el.hash !== 'string' || typeof el.isLeft !== 'boolean') {
                throw new ServerError('Invalid merkle proof path element: missing hash or isLeft');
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
  async verifyReceipt(receiptId: string, credential?: AgentCredential): Promise<boolean> {
    if (!receiptId) {
      throw new TrustplaneError('INVALID_RECEIPT_ID', 'receiptId is required');
    }

    const url = `${this.baseUrl}/v1/audit/receipt/${encodeURIComponent(receiptId)}`;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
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
      throw new TrustplaneError('RECEIPT_VERIFY_FAILED', `Receipt verification failed: ${res.status}`);
    }

    const result = await res.json() as { verified: boolean };
    return result.verified;
  }
}
