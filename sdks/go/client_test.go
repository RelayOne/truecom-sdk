package trustplane

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestNewClient_Valid(t *testing.T) {
	c, err := NewClient("tp_key_test", "org_test")
	if err != nil {
		t.Fatalf("NewClient returned error: %v", err)
	}
	if c.Identity == nil {
		t.Error("Identity sub-client is nil")
	}
	if c.Pay == nil {
		t.Error("Pay sub-client is nil")
	}
	if c.Audit == nil {
		t.Error("Audit sub-client is nil")
	}
	if c.Registry == nil {
		t.Error("Registry sub-client is nil")
	}
	if c.Reputation == nil {
		t.Error("Reputation sub-client is nil")
	}
	if c.Delegation == nil {
		t.Error("Delegation sub-client is nil")
	}
}

func TestNewClient_EmptyAPIKey(t *testing.T) {
	_, err := NewClient("", "org_test")
	if err == nil {
		t.Fatal("expected error for empty apiKey")
	}
}

func TestNewClient_EmptyOrgID(t *testing.T) {
	_, err := NewClient("tp_key_test", "")
	if err == nil {
		t.Fatal("expected error for empty orgID")
	}
}

// exchangeHandler returns a handler that serves the API key exchange endpoint
// and then delegates all other requests to the provided inner handler.
func exchangeHandler(inner http.HandlerFunc) http.HandlerFunc {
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

func TestWithBaseURL(t *testing.T) {
	srv := httptest.NewServer(exchangeHandler(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(ServiceInfo{Version: "1.0.0", Status: "ok"})
	}))
	defer srv.Close()

	c, err := NewClient("tp_key_test", "org_test", WithBaseURL(srv.URL))
	if err != nil {
		t.Fatalf("NewClient: %v", err)
	}

	info, err := c.Info(context.Background())
	if err != nil {
		t.Fatalf("Info: %v", err)
	}
	if info.Version != "1.0.0" {
		t.Errorf("expected version 1.0.0, got %s", info.Version)
	}
	if info.Status != "ok" {
		t.Errorf("expected status ok, got %s", info.Status)
	}
}

func TestWithTimeout(t *testing.T) {
	c, err := NewClient("tp_key_test", "org_test", WithTimeout(5*time.Second))
	if err != nil {
		t.Fatalf("NewClient: %v", err)
	}
	if c == nil {
		t.Fatal("client is nil")
	}
}

func TestWithHTTPClient(t *testing.T) {
	custom := &http.Client{Timeout: 10 * time.Second}
	c, err := NewClient("tp_key_test", "org_test", WithHTTPClient(custom))
	if err != nil {
		t.Fatalf("NewClient: %v", err)
	}
	if c == nil {
		t.Fatal("client is nil")
	}
}

func TestClient_Headers(t *testing.T) {
	var gotAuth, gotOrgID, gotUA, gotDPoP string

	srv := httptest.NewServer(exchangeHandler(func(w http.ResponseWriter, r *http.Request) {
		gotAuth = r.Header.Get("Authorization")
		gotOrgID = r.Header.Get("X-Org-ID")
		gotUA = r.Header.Get("User-Agent")
		gotDPoP = r.Header.Get("DPoP")
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(ServiceInfo{Version: "1.0.0", Status: "ok"})
	}))
	defer srv.Close()

	c, err := NewClient("tp_key_xyz", "org_abc", WithBaseURL(srv.URL))
	if err != nil {
		t.Fatalf("NewClient: %v", err)
	}

	_, err = c.Info(context.Background())
	if err != nil {
		t.Fatalf("Info: %v", err)
	}

	if gotAuth != "DPoP test-access-token" {
		t.Errorf("Authorization: expected 'DPoP test-access-token', got %s", gotAuth)
	}
	if gotOrgID != "org_abc" {
		t.Errorf("X-Org-ID: expected org_abc, got %s", gotOrgID)
	}
	if gotUA != userAgent {
		t.Errorf("User-Agent: expected %s, got %s", userAgent, gotUA)
	}
	if gotDPoP == "" {
		t.Error("DPoP header was not set")
	}
}

func TestClient_ErrorParsing(t *testing.T) {
	tests := []struct {
		name       string
		status     int
		body       string
		expectType string
	}{
		{
			name:       "401 authentication",
			status:     401,
			body:       `{"error":"Invalid API key"}`,
			expectType: "*trustplane.AuthenticationError",
		},
		{
			name:       "403 authorization",
			status:     403,
			body:       `{"error":"Forbidden"}`,
			expectType: "*trustplane.AuthorizationError",
		},
		{
			name:       "403 policy denied",
			status:     403,
			body:       `{"error":"Policy denied","type":"policy_denied","denial_reasons":["amount exceeds limit"]}`,
			expectType: "*trustplane.PolicyDeniedError",
		},
		{
			name:       "422 validation",
			status:     422,
			body:       `{"error":"Validation failed","errors":[{"field":"amount","message":"required"}]}`,
			expectType: "*trustplane.ValidationError",
		},
		{
			name:       "429 rate limit",
			status:     429,
			body:       `{"error":"Rate limited","retry_after":2.5}`,
			expectType: "*trustplane.RateLimitError",
		},
		{
			name:       "500 server error",
			status:     500,
			body:       `{"error":"Internal server error"}`,
			expectType: "*trustplane.ServerError",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			srv := httptest.NewServer(exchangeHandler(func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(tt.status)
				w.Write([]byte(tt.body))
			}))
			defer srv.Close()

			c, err := NewClient("tp_key_test", "org_test", WithBaseURL(srv.URL))
			if err != nil {
				t.Fatalf("NewClient: %v", err)
			}

			_, err = c.Info(context.Background())
			if err == nil {
				t.Fatal("expected error")
			}

			typeName := typeString(err)
			if typeName != tt.expectType {
				t.Errorf("expected error type %s, got %s (%v)", tt.expectType, typeName, err)
			}
		})
	}
}

func TestClient_ContextCancellation(t *testing.T) {
	srv := httptest.NewServer(exchangeHandler(func(w http.ResponseWriter, r *http.Request) {
		time.Sleep(5 * time.Second)
		w.WriteHeader(200)
	}))
	defer srv.Close()

	c, err := NewClient("tp_key_test", "org_test", WithBaseURL(srv.URL), WithTimeout(10*time.Second))
	if err != nil {
		t.Fatalf("NewClient: %v", err)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 100*time.Millisecond)
	defer cancel()

	_, err = c.Info(ctx)
	if err == nil {
		t.Fatal("expected error from cancelled context")
	}
}

// typeString returns the Go type name as a string for test assertions.
func typeString(v any) string {
	return fmt.Sprintf("%T", v)
}
