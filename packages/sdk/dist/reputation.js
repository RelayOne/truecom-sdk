"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ReputationClient = void 0;
const errors_js_1 = require("./errors.js");
/** Client for querying agent reputation scores and submitting feedback. */
class ReputationClient {
    baseUrl;
    constructor(baseUrl) {
        (0, errors_js_1.validateBaseUrl)(baseUrl, 'ReputationClient');
        this.baseUrl = baseUrl;
    }
    /**
     * Retrieve the current reputation score for an agent.
     * @param agentId - Agent identifier to look up.
     * @param credential - Optional agent credential for authenticated queries.
     * @returns The agent's composite reputation score.
     * @throws {ServerError} If the reputation query fails.
     */
    async getScore(agentId, credential) {
        const url = `${this.baseUrl}/v1/reputation/${encodeURIComponent(agentId)}`;
        const headers = { 'Accept': 'application/json' };
        if (credential) {
            const proof = await credential.dpopManager.generateProof('GET', url, credential.accessToken);
            headers['Authorization'] = `DPoP ${credential.accessToken}`;
            headers['DPoP'] = proof;
        }
        const res = await fetch(url, { headers });
        if (!res.ok)
            throw new errors_js_1.ServerError(`Reputation query failed: ${res.status}`);
        const raw = await res.json();
        if (!raw || typeof raw !== 'object') {
            throw new errors_js_1.ServerError('Invalid reputation response: not an object');
        }
        const data = raw;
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
    async getHistory(agentId, limit = 10, credential) {
        const url = `${this.baseUrl}/v1/reputation/${encodeURIComponent(agentId)}/history?limit=${limit}`;
        const headers = { 'Accept': 'application/json' };
        if (credential) {
            const proof = await credential.dpopManager.generateProof('GET', url, credential.accessToken);
            headers['Authorization'] = `DPoP ${credential.accessToken}`;
            headers['DPoP'] = proof;
        }
        const res = await fetch(url, { headers });
        if (!res.ok)
            throw new errors_js_1.ServerError(`Reputation history failed: ${res.status}`);
        const data = await res.json();
        return data.events ?? [];
    }
    /**
     * Submit reputation feedback for an agent after a transaction.
     * @param params - Feedback details including agent ID, transaction ID, rating, and comment.
     * @param credential - Agent credential authorizing the feedback submission.
     * @returns Confirmation with feedback ID and processing status.
     * @throws {ServerError} If the feedback submission fails.
     */
    async submitFeedback(params, credential) {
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
        if (!res.ok)
            throw new errors_js_1.ServerError(`Feedback submission failed: ${res.status}`);
        const raw = await res.json();
        if (!raw || typeof raw !== 'object') {
            throw new errors_js_1.ServerError('Invalid feedback response: not an object');
        }
        const data = raw;
        return {
            id: typeof data.id === 'string' ? data.id : '',
            status: typeof data.status === 'string' ? data.status : 'submitted',
        };
    }
}
exports.ReputationClient = ReputationClient;
//# sourceMappingURL=reputation.js.map