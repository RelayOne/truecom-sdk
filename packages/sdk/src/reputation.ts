import { TrustplaneError, ServerError, validateBaseUrl } from './errors.js';
import type { AgentCredential } from './identity.js';

/** Composite reputation score for an agent. */
export interface ReputationScore {
  /** SPIFFE ID or agent identifier. */
  agentId: string;
  /** Overall reputation score (0-100). */
  overall: number;
  /** Total number of completed transactions. */
  transactionCount: number;
  /** Fraction of transactions that completed successfully (0-1). */
  successRate: number;
  /** Average response time in milliseconds. */
  avgResponseTimeMs: number;
  /** Fraction of transactions that resulted in disputes (0-1). */
  disputeRate: number;
  /** ISO-8601 timestamp when this score was last recalculated. */
  lastUpdated: string;
}

/** A single reputation-affecting event in an agent's history. */
export interface ReputationEvent {
  /** Unique event identifier. */
  id: string;
  /** Agent this event applies to. */
  agentId: string;
  /** Event type (e.g. transaction_complete, dispute_opened). */
  type: string;
  /** Score delta or absolute score associated with this event. */
  score: number;
  /** ISO-8601 timestamp when this event occurred. */
  timestamp: string;
}

/** Result of submitting reputation feedback. */
export interface FeedbackResult {
  /** Unique identifier for the submitted feedback. */
  id: string;
  /** Processing status of the feedback (e.g. submitted, accepted). */
  status: string;
}

/** Client for querying agent reputation scores and submitting feedback. */
export class ReputationClient {
  private baseUrl: string;

  constructor(baseUrl: string) {
    validateBaseUrl(baseUrl, 'ReputationClient');
    this.baseUrl = baseUrl;
  }

  /**
   * Retrieve the current reputation score for an agent.
   * @param agentId - Agent identifier to look up.
   * @param credential - Optional agent credential for authenticated queries.
   * @returns The agent's composite reputation score.
   * @throws {ServerError} If the reputation query fails.
   */
  async getScore(agentId: string, credential?: AgentCredential): Promise<ReputationScore> {
    const url = `${this.baseUrl}/v1/reputation/${encodeURIComponent(agentId)}`;
    const headers: Record<string, string> = { 'Accept': 'application/json' };
    if (credential) {
      const proof = await credential.dpopManager.generateProof('GET', url, credential.accessToken);
      headers['Authorization'] = `DPoP ${credential.accessToken}`;
      headers['DPoP'] = proof;
    }
    const res = await fetch(url, { headers });
    if (!res.ok) throw new ServerError(`Reputation query failed: ${res.status}`);
    const raw = await res.json();
    if (!raw || typeof raw !== 'object') {
      throw new ServerError('Invalid reputation response: not an object');
    }
    const data = raw as Record<string, unknown>;
    return {
      agentId: typeof data.agent_id === 'string' ? data.agent_id : agentId,
      overall: typeof data.overall === 'number' ? data.overall : 0,
      transactionCount: typeof data.transaction_count === 'number' ? data.transaction_count : 0,
      successRate: typeof data.success_rate === 'number' ? data.success_rate : 0,
      avgResponseTimeMs: typeof data.avg_response_time_ms === 'number' ? data.avg_response_time_ms : 0,
      disputeRate: typeof data.dispute_rate === 'number' ? data.dispute_rate : 0,
      lastUpdated: typeof data.last_updated === 'string' ? data.last_updated : new Date().toISOString(),
    };
  }

  /**
   * Retrieve recent reputation events for an agent.
   * @param agentId - Agent identifier to look up.
   * @param limit - Maximum number of events to return (default 10).
   * @param credential - Optional agent credential for authenticated queries.
   * @returns List of reputation events in reverse chronological order.
   * @throws {ServerError} If the history query fails.
   */
  async getHistory(agentId: string, limit = 10, credential?: AgentCredential): Promise<ReputationEvent[]> {
    const url = `${this.baseUrl}/v1/reputation/${encodeURIComponent(agentId)}/history?limit=${limit}`;
    const headers: Record<string, string> = { 'Accept': 'application/json' };
    if (credential) {
      const proof = await credential.dpopManager.generateProof('GET', url, credential.accessToken);
      headers['Authorization'] = `DPoP ${credential.accessToken}`;
      headers['DPoP'] = proof;
    }
    const res = await fetch(url, { headers });
    if (!res.ok) throw new ServerError(`Reputation history failed: ${res.status}`);
    const data = await res.json() as { events?: ReputationEvent[] };
    return data.events ?? [];
  }

  /**
   * Submit reputation feedback for an agent after a transaction.
   * @param params - Feedback details including agent ID, transaction ID, rating, and comment.
   * @param credential - Agent credential authorizing the feedback submission.
   * @returns Confirmation with feedback ID and processing status.
   * @throws {ServerError} If the feedback submission fails.
   */
  async submitFeedback(
    params: { agentId: string; transactionId: string; rating: number; comment: string },
    credential: AgentCredential,
  ): Promise<FeedbackResult> {
    const url = `${this.baseUrl}/v1/reputation/feedback`;
    const proof = await credential.dpopManager.generateProof('POST', url, credential.accessToken);
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `DPoP ${credential.accessToken}`,
        'DPoP': proof,
      },
      body: JSON.stringify({
        agent_id: params.agentId,
        transaction_id: params.transactionId,
        rating: params.rating,
        comment: params.comment,
      }),
    });
    if (!res.ok) throw new ServerError(`Feedback submission failed: ${res.status}`);
    const raw = await res.json();
    if (!raw || typeof raw !== 'object') {
      throw new ServerError('Invalid feedback response: not an object');
    }
    const data = raw as Record<string, unknown>;
    return {
      id: typeof data.id === 'string' ? data.id : '',
      status: typeof data.status === 'string' ? data.status : 'submitted',
    };
  }
}
