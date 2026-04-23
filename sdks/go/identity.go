package trustplane

import (
	"context"
	"fmt"
)

// IdentityClient provides operations for agent identity management.
// It corresponds to the Identity Service in the TrustPlane architecture.
type IdentityClient struct {
	http *httpClient
}

// IdentifyRequest holds parameters for identifying (authenticating) an agent.
type IdentifyRequest struct {
	// AgentName is a human-readable name for the agent.
	AgentName string `json:"agent_name"`
	// Capabilities lists the capabilities the agent is requesting.
	Capabilities []string `json:"capabilities,omitempty"`
	// Metadata carries additional key/value pairs.
	Metadata map[string]string `json:"metadata,omitempty"`
}

// Identify authenticates an agent and returns its verified identity.
// This triggers SPIFFE SVID validation, DID resolution, and delegation
// chain verification on the server side.
func (c *IdentityClient) Identify(ctx context.Context, req *IdentifyRequest) (*AgentIdentity, error) {
	if req == nil {
		return nil, fmt.Errorf("trustplane: IdentifyRequest must not be nil")
	}
	if req.AgentName == "" {
		return nil, fmt.Errorf("trustplane: AgentName must not be empty")
	}

	var identity AgentIdentity
	err := c.http.do(ctx, &request{
		method: "POST",
		path:   "/v1/identity/identify",
		body:   req,
	}, &identity)
	if err != nil {
		return nil, err
	}
	return &identity, nil
}

// Get retrieves an agent identity by its agent ID.
func (c *IdentityClient) Get(ctx context.Context, agentID string) (*AgentIdentity, error) {
	if agentID == "" {
		return nil, fmt.Errorf("trustplane: agentID must not be empty")
	}

	var identity AgentIdentity
	err := c.http.do(ctx, &request{
		method: "GET",
		path:   "/v1/identity/agents/" + agentID,
	}, &identity)
	if err != nil {
		return nil, err
	}
	return &identity, nil
}

// Verify validates an agent identity and returns whether it is still valid.
func (c *IdentityClient) Verify(ctx context.Context, agentID string) (*AgentIdentity, error) {
	if agentID == "" {
		return nil, fmt.Errorf("trustplane: agentID must not be empty")
	}

	var identity AgentIdentity
	err := c.http.do(ctx, &request{
		method: "POST",
		path:   "/v1/identity/agents/" + agentID + "/verify",
	}, &identity)
	if err != nil {
		return nil, err
	}
	return &identity, nil
}

// Revoke invalidates an agent identity so it can no longer be used.
func (c *IdentityClient) Revoke(ctx context.Context, agentID string) error {
	if agentID == "" {
		return fmt.Errorf("trustplane: agentID must not be empty")
	}

	return c.http.do(ctx, &request{
		method: "POST",
		path:   "/v1/identity/agents/" + agentID + "/revoke",
	}, nil)
}

// List returns a paginated list of agent identities for the organisation.
func (c *IdentityClient) List(ctx context.Context, params *ListParams) (*PaginatedList[AgentIdentity], error) {
	query := make(map[string]string)
	if params != nil {
		if params.Limit > 0 {
			query["limit"] = fmt.Sprintf("%d", params.Limit)
		}
		if params.Cursor != "" {
			query["cursor"] = params.Cursor
		}
	}

	var list PaginatedList[AgentIdentity]
	err := c.http.do(ctx, &request{
		method: "GET",
		path:   "/v1/identity/agents",
		query:  query,
	}, &list)
	if err != nil {
		return nil, err
	}
	return &list, nil
}

// RotateKeysRequest holds parameters for rotating an agent's DPoP key pair.
type RotateKeysRequest struct {
	AgentID string `json:"agent_id"`
}

// RotateKeys rotates the DPoP key pair for the given agent.
func (c *IdentityClient) RotateKeys(ctx context.Context, req *RotateKeysRequest) (*AgentIdentity, error) {
	if req == nil || req.AgentID == "" {
		return nil, fmt.Errorf("trustplane: AgentID must not be empty")
	}

	var identity AgentIdentity
	err := c.http.do(ctx, &request{
		method: "POST",
		path:   "/v1/identity/agents/" + req.AgentID + "/rotate-keys",
		body:   req,
	}, &identity)
	if err != nil {
		return nil, err
	}
	return &identity, nil
}
