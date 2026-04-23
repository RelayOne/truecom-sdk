package trustplane

import (
	"context"
	"fmt"
)

// ReputationClient provides operations for querying agent reputation
// scores derived from the audit ledger.
type ReputationClient struct {
	http *httpClient
}

// GetScore retrieves the current reputation score for an agent.
func (c *ReputationClient) GetScore(ctx context.Context, agentID string) (*ReputationScore, error) {
	if agentID == "" {
		return nil, fmt.Errorf("trustplane: agentID must not be empty")
	}

	var score ReputationScore
	err := c.http.do(ctx, &request{
		method: "GET",
		path:   "/v1/reputation/agents/" + agentID,
	}, &score)
	if err != nil {
		return nil, err
	}
	return &score, nil
}

// ReputationHistoryEntry is a point-in-time reputation score.
type ReputationHistoryEntry struct {
	// Score is the reputation score at this point.
	Score float64 `json:"score"`
	// Factors contains the contributing dimensions.
	Factors map[string]float64 `json:"factors,omitempty"`
	// Timestamp is when this score was computed.
	Timestamp string `json:"timestamp"`
}

// GetHistory retrieves the reputation score history for an agent.
func (c *ReputationClient) GetHistory(ctx context.Context, agentID string, params *ListParams) (*PaginatedList[ReputationHistoryEntry], error) {
	if agentID == "" {
		return nil, fmt.Errorf("trustplane: agentID must not be empty")
	}

	query := make(map[string]string)
	if params != nil {
		if params.Limit > 0 {
			query["limit"] = fmt.Sprintf("%d", params.Limit)
		}
		if params.Cursor != "" {
			query["cursor"] = params.Cursor
		}
	}

	var list PaginatedList[ReputationHistoryEntry]
	err := c.http.do(ctx, &request{
		method: "GET",
		path:   "/v1/reputation/agents/" + agentID + "/history",
		query:  query,
	}, &list)
	if err != nil {
		return nil, err
	}
	return &list, nil
}

// CompareRequest holds parameters for comparing the reputation of
// multiple agents.
type CompareRequest struct {
	// AgentIDs lists the agents to compare.
	AgentIDs []string `json:"agent_ids"`
}

// CompareResult maps agent IDs to their current reputation scores.
type CompareResult struct {
	// Scores maps each requested agent ID to its reputation score.
	Scores map[string]*ReputationScore `json:"scores"`
}

// Compare retrieves and returns reputation scores for multiple agents
// in a single call, enabling side-by-side comparison.
func (c *ReputationClient) Compare(ctx context.Context, req *CompareRequest) (*CompareResult, error) {
	if req == nil {
		return nil, fmt.Errorf("trustplane: CompareRequest must not be nil")
	}
	if len(req.AgentIDs) == 0 {
		return nil, fmt.Errorf("trustplane: AgentIDs must not be empty")
	}

	var result CompareResult
	err := c.http.do(ctx, &request{
		method: "POST",
		path:   "/v1/reputation/compare",
		body:   req,
	}, &result)
	if err != nil {
		return nil, err
	}
	return &result, nil
}

// ReportRequest holds parameters for reporting agent behaviour that
// should influence reputation.
type ReportRequest struct {
	// AgentID is the agent being reported.
	AgentID string `json:"agent_id"`
	// EventType describes the behaviour (e.g. "payment.success", "payment.dispute").
	EventType string `json:"event_type"`
	// Details provides additional context.
	Details map[string]any `json:"details,omitempty"`
}

// Report submits a reputation-affecting event for an agent.
func (c *ReputationClient) Report(ctx context.Context, req *ReportRequest) error {
	if req == nil {
		return fmt.Errorf("trustplane: ReportRequest must not be nil")
	}
	if req.AgentID == "" {
		return fmt.Errorf("trustplane: AgentID must not be empty")
	}
	if req.EventType == "" {
		return fmt.Errorf("trustplane: EventType must not be empty")
	}

	return c.http.do(ctx, &request{
		method: "POST",
		path:   "/v1/reputation/reports",
		body:   req,
	}, nil)
}
