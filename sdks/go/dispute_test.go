package trustplane

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
)

// disputeExchangeHandler wraps a dispute-test handler with exchange endpoint support.
func disputeExchangeHandler(inner http.HandlerFunc) http.HandlerFunc {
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

// TestDisputeFreeFormUnchanged proves the pre-TP-4 wire format is still the
// default: absent structured fields means they don't appear in the body.
func TestDisputeFreeFormUnchanged(t *testing.T) {
	var captured map[string]interface{}
	srv := httptest.NewServer(disputeExchangeHandler(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(body, &captured)
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"dispute_id":  "00000000-0000-0000-0000-000000000001",
			"contract_id": "c1",
			"code":        "quality_shortfall",
			"state":       "filed",
		})
	}))
	defer srv.Close()

	client, err := NewClient("test-key", "org-test", WithBaseURL(srv.URL))
	if err != nil {
		t.Fatalf("NewClient: %v", err)
	}
	_, err = client.Dispute(context.Background(), "c1", DisputeParams{
		Code:     "quality_shortfall",
		Evidence: "output was low quality",
	})
	if err != nil {
		t.Fatalf("Dispute: %v", err)
	}
	for _, k := range []string{"descent_receipt_id", "dispute_category", "supporting_evidence"} {
		if _, present := captured[k]; present {
			t.Errorf("%s must be omitted when unset; got %+v", k, captured)
		}
	}
}

// TestDisputeStructured asserts the TP-4 fields round-trip on both the
// request body and the response DisputeHandle.
func TestDisputeStructured(t *testing.T) {
	var captured map[string]interface{}
	srv := httptest.NewServer(disputeExchangeHandler(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(body, &captured)
		w.Header().Set("Content-Type", "application/json")
		// Echo the structured fields back verbatim.
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"dispute_id":          "00000000-0000-0000-0000-000000000002",
			"contract_id":         "c2",
			"code":                captured["code"],
			"state":               "filed",
			"descent_receipt_id":  captured["descent_receipt_id"],
			"dispute_category":    captured["dispute_category"],
			"supporting_evidence": captured["supporting_evidence"],
		})
	}))
	defer srv.Close()

	client, err := NewClient("test-key", "org-test", WithBaseURL(srv.URL))
	if err != nil {
		t.Fatalf("NewClient: %v", err)
	}
	handle, err := client.Dispute(context.Background(), "c2", DisputeParams{
		Code:               StokeCategoryStubContent,
		Evidence:           "output was empty boilerplate",
		DescentReceiptID:   "01933f00-0000-7000-8000-000000000001",
		DisputeCategory:    StokeCategoryStubContent,
		SupportingEvidence: []string{"evt:tool-call:1", "evt:tool-call:2"},
	})
	if err != nil {
		t.Fatalf("Dispute: %v", err)
	}

	// Request body assertions.
	if captured["descent_receipt_id"] != "01933f00-0000-7000-8000-000000000001" {
		t.Errorf("descent_receipt_id body mismatch: %+v", captured["descent_receipt_id"])
	}
	if captured["dispute_category"] != StokeCategoryStubContent {
		t.Errorf("dispute_category body mismatch: %+v", captured["dispute_category"])
	}
	arr, ok := captured["supporting_evidence"].([]interface{})
	if !ok || len(arr) != 2 {
		t.Errorf("supporting_evidence body mismatch: %+v", captured["supporting_evidence"])
	}

	// Response handle assertions.
	if handle.DescentReceiptID != "01933f00-0000-7000-8000-000000000001" {
		t.Errorf("handle descent_receipt_id mismatch: %+v", handle)
	}
	if handle.DisputeCategory != StokeCategoryStubContent {
		t.Errorf("handle dispute_category mismatch: %+v", handle)
	}
	if len(handle.SupportingEvidence) != 2 {
		t.Errorf("handle supporting_evidence len mismatch: %+v", handle.SupportingEvidence)
	}
}

// TestStokeCategoryConstants guards the wire-format values shared with the
// Rust enum variant rename attributes in crates/dispute/src/codes.rs.
func TestStokeCategoryConstants(t *testing.T) {
	pairs := map[string]string{
		StokeCategoryIncompleteDelivery: "stoke_incomplete_delivery",
		StokeCategoryStubContent:        "stoke_stub_content",
		StokeCategoryWrongSpec:          "stoke_wrong_spec",
		StokeCategoryOffScope:           "stoke_off_scope",
		StokeCategoryQuality:            "stoke_quality",
	}
	for got, want := range pairs {
		if got != want {
			t.Errorf("constant %q does not match expected wire value %q", got, want)
		}
	}
}
