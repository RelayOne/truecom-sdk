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
export declare class ReputationClient {
    private baseUrl;
    constructor(baseUrl: string);
    /**
     * Retrieve the current reputation score for an agent.
     * @param agentId - Agent identifier to look up.
     * @param credential - Optional agent credential for authenticated queries.
     * @returns The agent's composite reputation score.
     * @throws {ServerError} If the reputation query fails.
     */
    getScore(agentId: string, credential?: AgentCredential): Promise<ReputationScore>;
    /**
     * Retrieve recent reputation events for an agent.
     * @param agentId - Agent identifier to look up.
     * @param limit - Maximum number of events to return (default 10).
     * @param credential - Optional agent credential for authenticated queries.
     * @returns List of reputation events in reverse chronological order.
     * @throws {ServerError} If the history query fails.
     */
    getHistory(agentId: string, limit?: number, credential?: AgentCredential): Promise<ReputationEvent[]>;
    /**
     * Submit reputation feedback for an agent after a transaction.
     * @param params - Feedback details including agent ID, transaction ID, rating, and comment.
     * @param credential - Agent credential authorizing the feedback submission.
     * @returns Confirmation with feedback ID and processing status.
     * @throws {ServerError} If the feedback submission fails.
     */
    submitFeedback(params: {
        agentId: string;
        transactionId: string;
        rating: number;
        comment: string;
    }, credential: AgentCredential): Promise<FeedbackResult>;
}
//# sourceMappingURL=reputation.d.ts.map