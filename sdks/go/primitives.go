package trustplane

import (
	"bytes"
	"context"
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"time"
)

// DiscoverySpec describes what kind of provider the caller is looking for.
type DiscoverySpec struct {
	Capability          string   `json:"capability"`
	MinTrust            *float64 `json:"min_trust,omitempty"`
	MaxPriceCents       *int64   `json:"max_price_cents,omitempty"`
	RequireFrameworks   []string `json:"require_frameworks,omitempty"`
	SovereigntyRequired bool     `json:"sovereignty_required,omitempty"`
	Tags                []string `json:"tags,omitempty"`
	Limit               int      `json:"limit,omitempty"`
}

// Money represents a monetary amount with currency.
type Money struct {
	Amount   string `json:"amount"`
	Currency string `json:"currency"`
}

// HireParams holds the parameters for hiring a provider.
type HireParams struct {
	Provider       string          `json:"provider_did"`
	Task           json.RawMessage `json:"task"`
	MaxCostCents   int64           `json:"max_cost_cents"`
	Currency       string          `json:"currency"`
	PayFrom        string          `json:"pay_from"`
	Verification   string          `json:"verification,omitempty"`
	IdempotencyKey string          `json:"idempotency_key,omitempty"`
}

// HireResult is returned after successfully hiring a provider.
type HireResult struct {
	ContractID       string `json:"contract_id"`
	EscrowID         string `json:"escrow_id"`
	FeeEstimateCents int64  `json:"fee_estimate_cents"`
	RouteComplexity  string `json:"route_complexity"`
	Status           string `json:"status"`
}

// VerificationResult is returned after verifying contract output.
type VerificationResult struct {
	ContractID     string          `json:"contract_id"`
	Tier           string          `json:"tier"`
	Passed         bool            `json:"passed"`
	DescentSummary *DescentSummary `json:"descent_summary,omitempty"`
}

// DescentSummary mirrors tp_verification::receipt::DescentSummary (TP-3).
// It is the structured audit trail emitted by Stoke's 8-tier
// verification-descent engine.
type DescentSummary struct {
	TiersUsed          []string         `json:"tiers_used"`
	SoftPassCount      uint32           `json:"soft_pass_count"`
	AnalystVerdicts    []AnalystVerdict `json:"analyst_verdicts"`
	ClassificationTree json.RawMessage  `json:"classification_tree,omitempty"`
	StokeSessionID     string           `json:"stoke_session_id"`
	DescentReceiptID   string           `json:"descent_receipt_id"`
}

// AnalystVerdict is a per-AC structured verdict from Stoke's analyst pass.
type AnalystVerdict struct {
	ACID        string `json:"ac_id"`
	Category    string `json:"category"` // code_bug | env_blocker | ac_bug | out_of_scope | pass
	RetryCount  uint32 `json:"retry_count"`
	EvidenceRef string `json:"evidence_ref,omitempty"`
}

// SettleTicket is returned after initiating settlement for a contract.
type SettleTicket struct {
	TicketID                string `json:"ticket_id"`
	ContractID              string `json:"contract_id"`
	Status                  string `json:"status"`
	EstimatedSettlementTime string `json:"estimated_settlement_time"`
}

// DisputeParams holds the parameters for filing a dispute.
// TP-4 added DescentReceiptID / DisputeCategory / SupportingEvidence — all
// optional; callers that omit them keep the pre-TP-4 wire format.
type DisputeParams struct {
	Code               string   `json:"code"`
	Evidence           string   `json:"evidence"`
	DescentReceiptID   string   `json:"descent_receipt_id,omitempty"`
	DisputeCategory    string   `json:"dispute_category,omitempty"`
	SupportingEvidence []string `json:"supporting_evidence,omitempty"`
}

// Stoke dispute-category constants (TP-4). These match the five server-side
// descent categories accepted on /v1/dispute.dispute_category and the five
// stoke_* codes on /v1/dispute.code.
const (
	StokeCategoryIncompleteDelivery = "stoke_incomplete_delivery"
	StokeCategoryStubContent        = "stoke_stub_content"
	StokeCategoryWrongSpec          = "stoke_wrong_spec"
	StokeCategoryOffScope           = "stoke_off_scope"
	StokeCategoryQuality            = "stoke_quality"
)

// DisputeHandle is returned after filing a dispute.
// TP-4 added echo fields for structured disputes; the three new fields are
// omitempty so free-form callers see the exact pre-TP-4 shape.
type DisputeHandle struct {
	DisputeID          string   `json:"dispute_id"`
	ContractID         string   `json:"contract_id"`
	Code               string   `json:"code"`
	State              string   `json:"state"`
	DescentReceiptID   string   `json:"descent_receipt_id,omitempty"`
	DisputeCategory    string   `json:"dispute_category,omitempty"`
	SupportingEvidence []string `json:"supporting_evidence,omitempty"`
}

// WrapParams holds the parameters for a wrapped API call.
type WrapParams struct {
	Rail        string            `json:"rail"`
	Endpoint    string            `json:"endpoint"`
	AmountCents int64             `json:"amount_cents"`
	Currency    string            `json:"currency"`
	Body        json.RawMessage   `json:"body,omitempty"`
	Headers     map[string]string `json:"headers,omitempty"`
	Method      string            `json:"method,omitempty"`
}

// WrapResult is returned after a wrapped API call.
type WrapResult struct {
	WrapID             string `json:"wrap_id"`
	Status             string `json:"status"`
	Rail               string `json:"rail"`
	ReputationRecorded bool   `json:"reputation_recorded"`
}

// Provider represents a discovered provider from the registry.
type Provider struct {
	DID        string  `json:"did"`
	TrustScore float64 `json:"trust_score"`
	Tier       string  `json:"registry_tier"`
}

// Find discovers providers matching the given specification.
func (c *Client) Find(ctx context.Context, spec DiscoverySpec) ([]Provider, error) {
	if spec.Capability == "" {
		return nil, fmt.Errorf("capability is required")
	}
	if spec.Limit == 0 {
		spec.Limit = 20
	}
	var resp struct {
		Providers []Provider `json:"providers"`
	}
	err := c.http.do(ctx, &request{method: "POST", path: "/v1/find", body: spec}, &resp)
	return resp.Providers, err
}

// Hire initiates a contract with a provider for a given task.
func (c *Client) Hire(ctx context.Context, p HireParams) (*HireResult, error) {
	if p.Provider == "" {
		return nil, fmt.Errorf("provider_did is required")
	}
	if p.MaxCostCents <= 0 {
		return nil, fmt.Errorf("max_cost_cents must be positive")
	}

	// Check if provider has a control plane that requires routing.
	entry, _ := getRegistryEntryByDID(ctx, c, p.Provider)
	if entry != nil && entry.ControlPlane != nil {
		cp := entry.ControlPlane
		if cp.Enforcement == "required" && cp.URL != nil && *cp.URL != "" {
			return postToControlPlane(ctx, *cp.URL, p, "", c.signingKey)
		}
		if cp.Enforcement == "preferred" && cp.URL != nil && *cp.URL != "" {
			result, err := postToControlPlane(ctx, *cp.URL, p, "", c.signingKey)
			if err == nil {
				return result, nil
			}
			// fall through to direct hire
		}
	}

	// Direct hire via TrustPlane gateway.
	var result HireResult
	err := c.http.do(ctx, &request{method: "POST", path: "/v1/hire", body: p}, &result)
	if err != nil {
		return nil, err
	}
	return &result, nil
}

// getRegistryEntryByDID fetches a registry entry by DID from the TrustPlane gateway.
// Returns nil, nil (not an error) when the entry is not found or unavailable —
// control plane routing is an enhancement; failure to look up should not block hire.
func getRegistryEntryByDID(ctx context.Context, c *Client, did string) (*RegistryEntry, error) {
	if did == "" {
		return nil, nil
	}
	var entry RegistryEntry
	err := c.http.do(ctx, &request{
		method: "GET",
		path:   "/v1/registry/did/" + did,
	}, &entry)
	if err != nil {
		// Fail-open: registry unavailable should not block hire.
		return nil, nil
	}
	return &entry, nil
}

// postToControlPlane sends a hire request to the provider's Router-Core control plane.
// If signingKey is non-nil, it computes X-TrustPlane-Signature as
// base64(Ed25519Sign(key, "POST.<path>.<timestamp_ms>.<sha256(body)>")) and
// attaches it to the request, resolving BLOCKED(B8-SIG).
func postToControlPlane(ctx context.Context, cpURL string, body interface{}, agentDID string, signingKey ed25519.PrivateKey) (*HireResult, error) {
	targetURL := cpURL + "/v1/hire"

	bodyBytes, err := json.Marshal(body)
	if err != nil {
		return nil, fmt.Errorf("trustplane: marshal hire body: %w", err)
	}

	ts := fmt.Sprintf("%d", time.Now().UnixMilli())

	// Build HTTP request manually (bypasses Client's auth — control plane has its own).
	req, err := http.NewRequestWithContext(ctx, "POST", targetURL, bytes.NewReader(bodyBytes))
	if err != nil {
		return nil, fmt.Errorf("trustplane: build control plane request: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-TrustPlane-Timestamp", ts)
	// X-TrustPlane-DID: set if agentDID available.
	if agentDID != "" {
		req.Header.Set("X-TrustPlane-DID", agentDID)
	}
	// Ed25519 signing: sign "POST./v1/hire.<ts_ms>.<sha256hex(body)>"
	if signingKey != nil {
		bodyHash := sha256.Sum256(bodyBytes)
		bodyHashHex := fmt.Sprintf("%x", bodyHash)
		signingInput := fmt.Sprintf("POST./v1/hire.%s.%s", ts, bodyHashHex)
		sig := ed25519.Sign(signingKey, []byte(signingInput))
		req.Header.Set("X-TrustPlane-Signature", base64.StdEncoding.EncodeToString(sig))
	}

	httpClient := &http.Client{Timeout: 30 * time.Second}
	resp, err := httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("trustplane: control plane request: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode >= 400 {
		return nil, fmt.Errorf("trustplane: control plane rejected hire: HTTP %d", resp.StatusCode)
	}

	var result HireResult
	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		return nil, fmt.Errorf("trustplane: decode control plane response: %w", err)
	}
	return &result, nil
}

// VerifyOption configures a VerifyOutput call.
type VerifyOption func(*verifyConfig)

// verifyConfig is the unexported accumulator for VerifyOption values. The
// fields are filled in by functional options; invalid values are recorded and
// validated lazily inside VerifyOutput so construction of an option never
// panics and callers can compose options from different modules without
// crashing on a typo.
type verifyConfig struct {
	tier           string
	tierSet        bool
	tierBadVal     string // set when WithTier received a non-whitelisted value
	descentSummary *DescentSummary
}

// TierOptimistic, TierChallenged, TierArbitration are the three valid
// verification tiers accepted by the gateway (matches the server-side
// enum at crates/gateway/src/server.rs:4715).
const (
	TierOptimistic  = "optimistic"
	TierChallenged  = "challenged"
	TierArbitration = "arbitration"
)

// validTiers is the accepted set; kept private to force callers to use the
// exported Tier* constants.
var validTiers = map[string]struct{}{
	TierOptimistic:  {},
	TierChallenged:  {},
	TierArbitration: {},
}

// WithTier sets the verification tier. Valid values are TierOptimistic,
// TierChallenged, and TierArbitration. Invalid values are recorded and cause
// the subsequent VerifyOutput call to return a *ValidationError with
// Field="tier" before any HTTP request is issued.
func WithTier(t string) VerifyOption {
	return func(c *verifyConfig) {
		c.tierSet = true
		if _, ok := validTiers[t]; !ok {
			c.tierBadVal = t
			return
		}
		c.tier = t
	}
}

// WithDescentSummary attaches a Stoke descent summary to the verify-output
// call (TP-3). TrustPlane persists it as JSONB on the verification_runs row
// and echoes it back on the response so subsequent disputes can reference
// the audit trail via descent_receipt_id.
func WithDescentSummary(ds *DescentSummary) VerifyOption {
	return func(c *verifyConfig) {
		c.descentSummary = ds
	}
}

// VerifyOutput requests verification of a contract's output.
// Callers may pass WithTier to select a verification tier; default is
// TierOptimistic. An invalid tier returns *ValidationError without issuing
// any HTTP request.
func (c *Client) VerifyOutput(ctx context.Context, contractID string, output interface{}, opts ...VerifyOption) (*VerificationResult, error) {
	cfg := verifyConfig{tier: TierOptimistic}
	for _, o := range opts {
		o(&cfg)
	}
	if cfg.tierSet && cfg.tierBadVal != "" {
		return nil, &ValidationError{
			TrustplaneError: TrustplaneError{Message: fmt.Sprintf("invalid verification tier: %q", cfg.tierBadVal)},
			Errors: []FieldError{{
				Field:   "tier",
				Message: "must be one of optimistic, challenged, arbitration",
			}},
		}
	}
	body := map[string]interface{}{
		"contract_id": contractID,
		"tier":        cfg.tier,
		"output":      output,
	}
	if cfg.descentSummary != nil {
		body["descent_summary"] = cfg.descentSummary
	}
	var result VerificationResult
	err := c.http.do(ctx, &request{method: "POST", path: "/v1/verify-output", body: body}, &result)
	if err != nil {
		return nil, err
	}
	return &result, nil
}

// Settle initiates settlement for a completed contract.
func (c *Client) Settle(ctx context.Context, contractID string) (*SettleTicket, error) {
	body := map[string]string{"contract_id": contractID}
	var result SettleTicket
	err := c.http.do(ctx, &request{method: "POST", path: "/v1/settle", body: body}, &result)
	if err != nil {
		return nil, err
	}
	return &result, nil
}

// Dispute files a dispute against a contract.  TP-4: DisputeParams now
// carries optional descent_receipt_id / dispute_category / supporting_evidence
// for structured disputes; all three are forwarded when set and omitted
// otherwise.
func (c *Client) Dispute(ctx context.Context, contractID string, p DisputeParams) (*DisputeHandle, error) {
	if p.Evidence == "" {
		return nil, fmt.Errorf("evidence is required")
	}
	body := map[string]interface{}{
		"contract_id": contractID,
		"code":        p.Code,
		"evidence":    p.Evidence,
	}
	if p.DescentReceiptID != "" {
		body["descent_receipt_id"] = p.DescentReceiptID
	}
	if p.DisputeCategory != "" {
		body["dispute_category"] = p.DisputeCategory
	}
	if len(p.SupportingEvidence) > 0 {
		body["supporting_evidence"] = p.SupportingEvidence
	}
	var result DisputeHandle
	err := c.http.do(ctx, &request{method: "POST", path: "/v1/dispute", body: body}, &result)
	if err != nil {
		return nil, err
	}
	return &result, nil
}

// Wrap executes a wrapped API call through TrustPlane's payment rail.
func (c *Client) Wrap(ctx context.Context, p WrapParams) (*WrapResult, error) {
	if p.Endpoint == "" {
		return nil, fmt.Errorf("endpoint is required")
	}
	var result WrapResult
	err := c.http.do(ctx, &request{method: "POST", path: "/v1/wrap", body: p}, &result)
	if err != nil {
		return nil, err
	}
	return &result, nil
}

// Fetch retrieves data from a URL through TrustPlane.
func (c *Client) Fetch(ctx context.Context, url string) (map[string]interface{}, error) {
	body := map[string]string{"url": url}
	var result map[string]interface{}
	err := c.http.do(ctx, &request{method: "POST", path: "/v1/fetch", body: body}, &result)
	return result, err
}
