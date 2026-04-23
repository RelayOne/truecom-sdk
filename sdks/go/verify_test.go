package trustplane

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
)

// verifyExchangeHandler wraps a verify-test handler with exchange endpoint support.
func verifyExchangeHandler(inner http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/v1/auth/apikey-exchange" {
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(map[string]interface{}{
				"access_token": "test-access-token",
				"expires_in":   3600,
			})
			return
		}
		inner(w, r)
	}
}

// TestVerifyOutputDefaultTierOptimistic asserts that omitting opts yields
// tier="optimistic" on the outgoing request body.
func TestVerifyOutputDefaultTierOptimistic(t *testing.T) {
	var captured map[string]interface{}
	srv := httptest.NewServer(verifyExchangeHandler(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(body, &captured)
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"contract_id": "c1", "tier": "optimistic", "passed": true,
		})
	}))
	defer srv.Close()

	client, err := NewClient("test-key", "org-test", WithBaseURL(srv.URL))
	if err != nil {
		t.Fatalf("NewClient: %v", err)
	}
	if _, err := client.VerifyOutput(context.Background(), "c1", map[string]string{"k": "v"}); err != nil {
		t.Fatalf("VerifyOutput: %v", err)
	}
	if captured["tier"] != "optimistic" {
		t.Errorf("expected tier=optimistic, got %v", captured["tier"])
	}
}

// TestVerifyOutputWithTierChallenged asserts WithTier(TierChallenged) maps to
// tier="challenged" on the wire.
func TestVerifyOutputWithTierChallenged(t *testing.T) {
	var captured map[string]interface{}
	srv := httptest.NewServer(verifyExchangeHandler(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(body, &captured)
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"contract_id": "c1", "tier": "challenged", "passed": true,
		})
	}))
	defer srv.Close()

	client, err := NewClient("test-key", "org-test", WithBaseURL(srv.URL))
	if err != nil {
		t.Fatalf("NewClient: %v", err)
	}
	if _, err := client.VerifyOutput(context.Background(), "c1", map[string]string{"k": "v"}, WithTier(TierChallenged)); err != nil {
		t.Fatalf("VerifyOutput: %v", err)
	}
	if captured["tier"] != "challenged" {
		t.Errorf("expected tier=challenged, got %v", captured["tier"])
	}
}

// TestVerifyOutputWithTierArbitration asserts the third tier constant works.
func TestVerifyOutputWithTierArbitration(t *testing.T) {
	var captured map[string]interface{}
	srv := httptest.NewServer(verifyExchangeHandler(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(body, &captured)
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"contract_id": "c1", "tier": "arbitration", "passed": true,
		})
	}))
	defer srv.Close()

	client, err := NewClient("test-key", "org-test", WithBaseURL(srv.URL))
	if err != nil {
		t.Fatalf("NewClient: %v", err)
	}
	if _, err := client.VerifyOutput(context.Background(), "c1", map[string]string{"k": "v"}, WithTier(TierArbitration)); err != nil {
		t.Fatalf("VerifyOutput: %v", err)
	}
	if captured["tier"] != "arbitration" {
		t.Errorf("expected tier=arbitration, got %v", captured["tier"])
	}
}

// TestVerifyOutputWithTierBogusReturnsValidationError asserts that an invalid
// tier string returns *ValidationError with Field="tier" and issues ZERO HTTP
// requests.
func TestVerifyOutputWithTierBogusReturnsValidationError(t *testing.T) {
	hits := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits++
		w.WriteHeader(http.StatusOK)
	}))
	defer srv.Close()

	client, err := NewClient("test-key", "org-test", WithBaseURL(srv.URL))
	if err != nil {
		t.Fatalf("NewClient: %v", err)
	}
	_, err = client.VerifyOutput(context.Background(), "c1", map[string]string{"k": "v"}, WithTier("bogus"))
	if err == nil {
		t.Fatal("expected error for invalid tier, got nil")
	}
	ve, ok := err.(*ValidationError)
	if !ok {
		t.Fatalf("expected *ValidationError, got %T: %v", err, err)
	}
	if len(ve.Errors) != 1 || ve.Errors[0].Field != "tier" {
		t.Errorf("expected FieldError{Field:\"tier\"}, got %+v", ve.Errors)
	}
	if hits != 0 {
		t.Errorf("expected 0 HTTP requests, got %d", hits)
	}
}

// TestTierConstantsMatchServerEnum guards against drift between the Go
// constants and the server's accepted-tier set.
func TestTierConstantsMatchServerEnum(t *testing.T) {
	if TierOptimistic != "optimistic" {
		t.Errorf("TierOptimistic = %q; want optimistic", TierOptimistic)
	}
	if TierChallenged != "challenged" {
		t.Errorf("TierChallenged = %q; want challenged", TierChallenged)
	}
	if TierArbitration != "arbitration" {
		t.Errorf("TierArbitration = %q; want arbitration", TierArbitration)
	}
}

// TestVerifyOutputWithDescentSummary asserts the TP-3 option threads a
// DescentSummary onto the outgoing request body and round-trips on the
// response.
func TestVerifyOutputWithDescentSummary(t *testing.T) {
	var captured map[string]interface{}
	srv := httptest.NewServer(verifyExchangeHandler(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(body, &captured)
		w.Header().Set("Content-Type", "application/json")
		// Echo descent_summary back, as the gateway does.
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"contract_id":     "c1",
			"tier":            "optimistic",
			"passed":          true,
			"descent_summary": captured["descent_summary"],
		})
	}))
	defer srv.Close()

	client, err := NewClient("test-key", "org-test", WithBaseURL(srv.URL))
	if err != nil {
		t.Fatalf("NewClient: %v", err)
	}

	ds := &DescentSummary{
		TiersUsed:     []string{"T1", "T2", "T8"},
		SoftPassCount: 1,
		AnalystVerdicts: []AnalystVerdict{
			{ACID: "AC-01", Category: "code_bug", RetryCount: 2},
		},
		StokeSessionID:   "stoke-session-xyz",
		DescentReceiptID: "01933f00-0000-7000-8000-000000000001",
	}
	result, err := client.VerifyOutput(
		context.Background(),
		"c1",
		map[string]string{"k": "v"},
		WithDescentSummary(ds),
	)
	if err != nil {
		t.Fatalf("VerifyOutput: %v", err)
	}

	sent, ok := captured["descent_summary"].(map[string]interface{})
	if !ok {
		t.Fatalf("expected descent_summary in request body, got %+v", captured)
	}
	if sent["descent_receipt_id"] != "01933f00-0000-7000-8000-000000000001" {
		t.Errorf("expected descent_receipt_id, got %+v", sent["descent_receipt_id"])
	}

	if result.DescentSummary == nil {
		t.Fatal("expected DescentSummary on response")
	}
	if result.DescentSummary.DescentReceiptID != "01933f00-0000-7000-8000-000000000001" {
		t.Errorf("response descent_receipt_id mismatch: %+v", result.DescentSummary)
	}
	if len(result.DescentSummary.AnalystVerdicts) != 1 {
		t.Errorf("expected 1 analyst verdict, got %d", len(result.DescentSummary.AnalystVerdicts))
	}
}

// TestVerifyOutputWithoutDescentSummaryOmitsField proves back-compat:
// when no WithDescentSummary option is passed, the request body contains
// NO descent_summary key at all.
func TestVerifyOutputWithoutDescentSummaryOmitsField(t *testing.T) {
	var captured map[string]interface{}
	srv := httptest.NewServer(verifyExchangeHandler(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(body, &captured)
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"contract_id": "c1", "tier": "optimistic", "passed": true,
		})
	}))
	defer srv.Close()

	client, err := NewClient("test-key", "org-test", WithBaseURL(srv.URL))
	if err != nil {
		t.Fatalf("NewClient: %v", err)
	}
	if _, err := client.VerifyOutput(context.Background(), "c1", map[string]string{"k": "v"}); err != nil {
		t.Fatalf("VerifyOutput: %v", err)
	}
	if _, present := captured["descent_summary"]; present {
		t.Errorf("descent_summary must be omitted when option not passed, got %+v", captured)
	}
}
