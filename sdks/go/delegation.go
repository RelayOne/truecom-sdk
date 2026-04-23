package trustplane

import (
	"context"
	"fmt"
)

// DelegationClient provides operations for managing delegation tokens.
// Delegation tokens form cryptographic chains proving that one principal
// authorized another to act on its behalf with specific scopes.
type DelegationClient struct {
	http *httpClient
}

// CreateDelegationRequest holds parameters for creating a new delegation
// token.
type CreateDelegationRequest struct {
	// Subject is the principal receiving the delegation.
	Subject string `json:"subject"`
	// Scopes lists the permitted actions (e.g. "payment:create", "audit:read").
	Scopes []string `json:"scopes"`
	// TTLSeconds is the token lifetime in seconds. Default is 3600 (1 hour).
	TTLSeconds int `json:"ttl_seconds,omitempty"`
	// Metadata carries additional key/value pairs.
	Metadata map[string]string `json:"metadata,omitempty"`
}

// Create issues a new delegation token from the caller (issuer) to the
// specified subject with the given scopes.
func (c *DelegationClient) Create(ctx context.Context, req *CreateDelegationRequest) (*DelegationToken, error) {
	if req == nil {
		return nil, fmt.Errorf("trustplane: CreateDelegationRequest must not be nil")
	}
	if req.Subject == "" {
		return nil, fmt.Errorf("trustplane: Subject must not be empty")
	}
	if len(req.Scopes) == 0 {
		return nil, fmt.Errorf("trustplane: Scopes must not be empty")
	}

	var token DelegationToken
	err := c.http.do(ctx, &request{
		method: "POST",
		path:   "/v1/delegation/tokens",
		body:   req,
	}, &token)
	if err != nil {
		return nil, err
	}
	return &token, nil
}

// Get retrieves a delegation token by ID.
func (c *DelegationClient) Get(ctx context.Context, tokenID string) (*DelegationToken, error) {
	if tokenID == "" {
		return nil, fmt.Errorf("trustplane: tokenID must not be empty")
	}

	var token DelegationToken
	err := c.http.do(ctx, &request{
		method: "GET",
		path:   "/v1/delegation/tokens/" + tokenID,
	}, &token)
	if err != nil {
		return nil, err
	}
	return &token, nil
}

// Verify checks that a delegation token is valid and not expired,
// returning the full token with its chain.
func (c *DelegationClient) Verify(ctx context.Context, tokenID string) (*DelegationToken, error) {
	if tokenID == "" {
		return nil, fmt.Errorf("trustplane: tokenID must not be empty")
	}

	var token DelegationToken
	err := c.http.do(ctx, &request{
		method: "POST",
		path:   "/v1/delegation/tokens/" + tokenID + "/verify",
	}, &token)
	if err != nil {
		return nil, err
	}
	return &token, nil
}

// Revoke invalidates a delegation token, preventing further use.
func (c *DelegationClient) Revoke(ctx context.Context, tokenID string) error {
	if tokenID == "" {
		return fmt.Errorf("trustplane: tokenID must not be empty")
	}

	return c.http.do(ctx, &request{
		method: "POST",
		path:   "/v1/delegation/tokens/" + tokenID + "/revoke",
	}, nil)
}

// List returns a paginated list of delegation tokens issued by the caller.
func (c *DelegationClient) List(ctx context.Context, params *DelegationListParams) (*PaginatedList[DelegationToken], error) {
	query := make(map[string]string)
	if params != nil {
		if params.Limit > 0 {
			query["limit"] = fmt.Sprintf("%d", params.Limit)
		}
		if params.Cursor != "" {
			query["cursor"] = params.Cursor
		}
		if params.Subject != "" {
			query["subject"] = params.Subject
		}
		if params.Active {
			query["active"] = "true"
		}
	}

	var list PaginatedList[DelegationToken]
	err := c.http.do(ctx, &request{
		method: "GET",
		path:   "/v1/delegation/tokens",
		query:  query,
	}, &list)
	if err != nil {
		return nil, err
	}
	return &list, nil
}

// DelegationListParams extends ListParams with delegation-specific filters.
type DelegationListParams struct {
	ListParams
	// Subject filters tokens by the delegatee.
	Subject string
	// Active filters to only non-expired, non-revoked tokens.
	Active bool
}

// GetChain retrieves the full delegation chain for a token, from the
// root issuer down to the leaf subject.
func (c *DelegationClient) GetChain(ctx context.Context, tokenID string) ([]DelegationToken, error) {
	if tokenID == "" {
		return nil, fmt.Errorf("trustplane: tokenID must not be empty")
	}

	var chain []DelegationToken
	err := c.http.do(ctx, &request{
		method: "GET",
		path:   "/v1/delegation/tokens/" + tokenID + "/chain",
	}, &chain)
	if err != nil {
		return nil, err
	}
	return chain, nil
}
