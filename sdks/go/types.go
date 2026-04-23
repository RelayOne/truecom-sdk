// Package trustplane provides a Go SDK for the TrustPlane API —
// developer infrastructure for AI-agent identity, payments, and audit.
package trustplane

import "time"

// AgentIdentity represents a verified agent identity returned by the
// Identity Service after SPIFFE SVID validation and DID resolution.
type AgentIdentity struct {
	// AgentID is the unique identifier for the agent (agent-level DID).
	AgentID string `json:"agent_id"`
	// OrgID is the organisation-level DID.
	OrgID string `json:"org_id"`
	// PlatformID is the platform-level DID.
	PlatformID string `json:"platform_id"`
	// SVID is the SPIFFE Verifiable Identity Document URI.
	SVID string `json:"svid"`
	// DelegationChain records the chain of delegation from org to agent.
	DelegationChain []string `json:"delegation_chain,omitempty"`
	// Capabilities advertises what the agent is permitted to do.
	Capabilities []string `json:"capabilities,omitempty"`
	// IssuedAt is when the identity was issued.
	IssuedAt time.Time `json:"issued_at"`
	// ExpiresAt is when the identity expires.
	ExpiresAt time.Time `json:"expires_at"`
	// Metadata carries additional service-defined key/value pairs.
	Metadata map[string]string `json:"metadata,omitempty"`
}

// PaymentIntent describes what an agent wants to pay and why.
type PaymentIntent struct {
	// ID is assigned by the server after creation.
	ID string `json:"id,omitempty"`
	// Amount is the payment amount as a decimal string (e.g. "12.50").
	Amount string `json:"amount"`
	// Currency is the ISO 4217 currency code (e.g. "USD").
	Currency string `json:"currency"`
	// Recipient identifies the payee.
	Recipient string `json:"recipient"`
	// Description is a human-readable or agent-generated description.
	Description string `json:"description,omitempty"`
	// Metadata carries caller-defined key/value pairs.
	Metadata map[string]string `json:"metadata,omitempty"`
	// IdempotencyKey prevents duplicate settlement.
	IdempotencyKey string `json:"idempotency_key,omitempty"`
}

// AuthorizationResult is the outcome of the 4-layer authorization stack.
type AuthorizationResult struct {
	// Allowed is true when the payment is authorized.
	Allowed bool `json:"allowed"`
	// IntentID links back to the PaymentIntent.
	IntentID string `json:"intent_id"`
	// TransactionID is the server-assigned transaction identifier.
	TransactionID string `json:"transaction_id"`
	// Layers contains per-layer verdicts.
	Layers []LayerVerdict `json:"layers,omitempty"`
	// RequiresApproval is true when HITL escalation is needed.
	RequiresApproval bool `json:"requires_approval"`
	// ApprovalID is populated when RequiresApproval is true.
	ApprovalID string `json:"approval_id,omitempty"`
	// DenialReasons lists reasons if Allowed is false.
	DenialReasons []string `json:"denial_reasons,omitempty"`
}

// LayerVerdict records the outcome of a single authorization layer.
type LayerVerdict struct {
	Layer   string `json:"layer"`
	Allowed bool   `json:"allowed"`
	Reason  string `json:"reason,omitempty"`
}

// PolicyResult describes the outcome of a policy evaluation.
type PolicyResult struct {
	// Allowed is true when the policy permits the action.
	Allowed bool `json:"allowed"`
	// PolicyID identifies the evaluated policy.
	PolicyID string `json:"policy_id"`
	// RuleID identifies the specific rule that fired.
	RuleID string `json:"rule_id,omitempty"`
	// DenialReasons lists reasons when Allowed is false.
	DenialReasons []string `json:"denial_reasons,omitempty"`
	// EvaluatedAt is the server-side evaluation timestamp.
	EvaluatedAt time.Time `json:"evaluated_at"`
}

// AuditEntry is a single hash-chained record in the append-only ledger.
type AuditEntry struct {
	// ID is the unique entry identifier.
	ID string `json:"id"`
	// TransactionID groups entries belonging to the same transaction.
	TransactionID string `json:"transaction_id"`
	// AgentID is the acting agent.
	AgentID string `json:"agent_id"`
	// Action describes what happened (e.g. "payment.authorized").
	Action string `json:"action"`
	// Details is an arbitrary JSON-compatible payload.
	Details map[string]any `json:"details,omitempty"`
	// Hash is the SHA-256 hash of this entry.
	Hash string `json:"hash"`
	// PreviousHash links to the preceding entry in the chain.
	PreviousHash string `json:"previous_hash"`
	// Timestamp is the RFC 3161 authenticated timestamp.
	Timestamp time.Time `json:"timestamp"`
	// MerkleRoot is populated when the entry is part of an anchored batch.
	MerkleRoot string `json:"merkle_root,omitempty"`
}

// ReputationScore encapsulates the trust score derived from audit history.
type ReputationScore struct {
	// AgentID is the agent whose reputation is described.
	AgentID string `json:"agent_id"`
	// Score is a value between 0.0 and 1.0.
	Score float64 `json:"score"`
	// Factors breaks the score into contributing dimensions.
	Factors map[string]float64 `json:"factors,omitempty"`
	// TransactionCount is the number of transactions considered.
	TransactionCount int64 `json:"transaction_count"`
	// LastUpdated is when the score was last recomputed.
	LastUpdated time.Time `json:"last_updated"`
}

// DelegationToken is a cryptographic proof that one principal authorized
// another to act on its behalf.
type DelegationToken struct {
	// ID is the unique token identifier.
	ID string `json:"id"`
	// Issuer is the principal that granted the delegation.
	Issuer string `json:"issuer"`
	// Subject is the principal that received the delegation.
	Subject string `json:"subject"`
	// Scopes lists the permitted actions (e.g. "payment:create").
	Scopes []string `json:"scopes"`
	// IssuedAt is when the token was created.
	IssuedAt time.Time `json:"issued_at"`
	// ExpiresAt is when the token expires.
	ExpiresAt time.Time `json:"expires_at"`
	// Signature is the Ed25519 signature over the token body.
	Signature string `json:"signature"`
	// Chain is the ordered list of token IDs forming the delegation chain.
	Chain []string `json:"chain,omitempty"`
}

// RegistryEntry describes an agent's advertisement in the discovery registry.
type RegistryEntry struct {
	// AgentID is the registered agent's identifier.
	AgentID string `json:"agent_id"`
	// DID is the TrustPlane decentralised identifier for this agent.
	DID string `json:"did,omitempty"`
	// Name is a human-readable display name.
	Name string `json:"name"`
	// Description summarises the agent's purpose.
	Description string `json:"description,omitempty"`
	// Capabilities lists the agent's advertised capabilities.
	Capabilities []string `json:"capabilities"`
	// Endpoint is the agent's service URL.
	Endpoint string `json:"endpoint"`
	// Status is "active", "inactive", or "suspended".
	Status string `json:"status"`
	// RegisteredAt is when the entry was created.
	RegisteredAt time.Time `json:"registered_at"`
	// UpdatedAt is the last modification timestamp.
	UpdatedAt time.Time `json:"updated_at"`
	// Metadata carries additional service-defined key/value pairs.
	Metadata map[string]string `json:"metadata,omitempty"`
	// ControlPlane is the Router-Core control plane configuration, if declared.
	ControlPlane *ControlPlane `json:"control_plane,omitempty"`
}

// ControlPlane describes a Router-Core control plane for an agent.
type ControlPlane struct {
	Type        *string `json:"type,omitempty"`
	URL         *string `json:"url,omitempty"`
	Enforcement string  `json:"enforcement"` // "none", "preferred", "required"
	Healthy     bool    `json:"healthy"`
}

// ServiceInfo is returned by the platform healthcheck/info endpoint.
type ServiceInfo struct {
	// Version is the API version string.
	Version string `json:"version"`
	// Status is "ok", "degraded", or "down".
	Status string `json:"status"`
	// Services maps service name to health status.
	Services map[string]string `json:"services,omitempty"`
}

// PaginatedList wraps a page of results with cursor-based pagination.
type PaginatedList[T any] struct {
	// Data contains the items on this page.
	Data []T `json:"data"`
	// HasMore is true when additional pages exist.
	HasMore bool `json:"has_more"`
	// Cursor should be passed to the next request to fetch the next page.
	Cursor string `json:"cursor,omitempty"`
	// Total is the total count of items (may be -1 if unknown).
	Total int64 `json:"total"`
}

// ListParams holds common query parameters for paginated list endpoints.
type ListParams struct {
	// Limit is the maximum number of items to return (default 20, max 100).
	Limit int `json:"limit,omitempty"`
	// Cursor is the opaque pagination cursor.
	Cursor string `json:"cursor,omitempty"`
}

// SettlementResult describes the outcome of an asynchronous settlement.
type SettlementResult struct {
	// TransactionID is the server-assigned transaction identifier.
	TransactionID string `json:"transaction_id"`
	// Status is "settled", "pending", "failed".
	Status string `json:"status"`
	// Rail is the payment rail used (e.g. "stripe", "ach", "rtp").
	Rail string `json:"rail,omitempty"`
	// Amount is the settled amount as a decimal string.
	Amount string `json:"amount"`
	// Currency is the ISO 4217 currency code.
	Currency string `json:"currency"`
	// SettledAt is when settlement completed (nil if pending).
	SettledAt *time.Time `json:"settled_at,omitempty"`
	// Receipt contains a verifiable receipt if available.
	Receipt *AuditEntry `json:"receipt,omitempty"`
}
