package trustplane

import (
	"context"
	"fmt"
)

// RegistryClient provides operations for the agent discovery registry.
// Agents register their capabilities here so other agents and services
// can find them.
type RegistryClient struct {
	http *httpClient
}

// RegisterRequest holds parameters for registering an agent in the
// discovery registry.
type RegisterRequest struct {
	// Name is the human-readable name for the agent.
	Name string `json:"name"`
	// Description summarises the agent's purpose.
	Description string `json:"description,omitempty"`
	// Capabilities lists the agent's advertised capabilities.
	Capabilities []string `json:"capabilities"`
	// Endpoint is the agent's service URL.
	Endpoint string `json:"endpoint"`
	// Metadata carries additional key/value pairs.
	Metadata map[string]string `json:"metadata,omitempty"`
}

// Register creates or updates a registry entry for the calling agent.
func (c *RegistryClient) Register(ctx context.Context, req *RegisterRequest) (*RegistryEntry, error) {
	if req == nil {
		return nil, fmt.Errorf("trustplane: RegisterRequest must not be nil")
	}
	if req.Name == "" {
		return nil, fmt.Errorf("trustplane: Name must not be empty")
	}
	if req.Endpoint == "" {
		return nil, fmt.Errorf("trustplane: Endpoint must not be empty")
	}

	var entry RegistryEntry
	err := c.http.do(ctx, &request{
		method: "POST",
		path:   "/v1/registry/agents",
		body:   req,
	}, &entry)
	if err != nil {
		return nil, err
	}
	return &entry, nil
}

// Get retrieves a registry entry by agent ID.
func (c *RegistryClient) Get(ctx context.Context, agentID string) (*RegistryEntry, error) {
	if agentID == "" {
		return nil, fmt.Errorf("trustplane: agentID must not be empty")
	}

	var entry RegistryEntry
	err := c.http.do(ctx, &request{
		method: "GET",
		path:   "/v1/registry/agents/" + agentID,
	}, &entry)
	if err != nil {
		return nil, err
	}
	return &entry, nil
}

// SearchParams holds search/filter parameters for registry lookups.
type SearchParams struct {
	ListParams
	// Capability filters agents by a required capability.
	Capability string
	// Status filters by registration status ("active", "inactive", "suspended").
	Status string
	// Query is a free-text search string matched against name and description.
	Query string
}

// Search returns a paginated list of registry entries matching the
// given criteria.
func (c *RegistryClient) Search(ctx context.Context, params *SearchParams) (*PaginatedList[RegistryEntry], error) {
	query := make(map[string]string)
	if params != nil {
		if params.Limit > 0 {
			query["limit"] = fmt.Sprintf("%d", params.Limit)
		}
		if params.Cursor != "" {
			query["cursor"] = params.Cursor
		}
		if params.Capability != "" {
			query["capability"] = params.Capability
		}
		if params.Status != "" {
			query["status"] = params.Status
		}
		if params.Query != "" {
			query["q"] = params.Query
		}
	}

	var list PaginatedList[RegistryEntry]
	err := c.http.do(ctx, &request{
		method: "GET",
		path:   "/v1/registry/agents",
		query:  query,
	}, &list)
	if err != nil {
		return nil, err
	}
	return &list, nil
}

// Update modifies an existing registry entry.
func (c *RegistryClient) Update(ctx context.Context, agentID string, req *RegisterRequest) (*RegistryEntry, error) {
	if agentID == "" {
		return nil, fmt.Errorf("trustplane: agentID must not be empty")
	}
	if req == nil {
		return nil, fmt.Errorf("trustplane: RegisterRequest must not be nil")
	}

	var entry RegistryEntry
	err := c.http.do(ctx, &request{
		method: "PUT",
		path:   "/v1/registry/agents/" + agentID,
		body:   req,
	}, &entry)
	if err != nil {
		return nil, err
	}
	return &entry, nil
}

// Deregister removes an agent from the discovery registry.
func (c *RegistryClient) Deregister(ctx context.Context, agentID string) error {
	if agentID == "" {
		return fmt.Errorf("trustplane: agentID must not be empty")
	}

	return c.http.do(ctx, &request{
		method: "DELETE",
		path:   "/v1/registry/agents/" + agentID,
	}, nil)
}

// ListCapabilities returns the set of all known capability strings
// advertised by agents in the registry.
func (c *RegistryClient) ListCapabilities(ctx context.Context) ([]string, error) {
	var caps []string
	err := c.http.do(ctx, &request{
		method: "GET",
		path:   "/v1/registry/capabilities",
	}, &caps)
	if err != nil {
		return nil, err
	}
	return caps, nil
}
