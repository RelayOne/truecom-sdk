package trustplane

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestHireRequiredEnforcementRoutesViaControlPlane(t *testing.T) {
	// Control plane mock server.
	controlPlaneCalled := false
	cpServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		controlPlaneCalled = true
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"contract_id": "cp-contract-123",
			"status":      "active",
		})
	}))
	defer cpServer.Close()

	cpURL := cpServer.URL

	// Gateway mock: returns a registry entry with required enforcement.
	gatewayServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/v1/auth/apikey-exchange" {
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(map[string]interface{}{
				"access_token": "test-access-token",
				"expires_in":   3600,
			})
			return
		}
		if r.Method == "GET" {
			// Registry DID lookup.
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(map[string]interface{}{
				"did":           "did:web:acme.agency:agent",
				"registry_tier": "verified",
				"control_plane": map[string]interface{}{
					"type":        "router-core",
					"url":         cpURL,
					"enforcement": "required",
					"healthy":     true,
				},
			})
			return
		}
		// Fallback: direct hire (should NOT be called for "required" enforcement).
		t.Error("direct hire was called — expected control plane routing")
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{})
	}))
	defer gatewayServer.Close()

	client, err := NewClient("test-key", "org-test", WithBaseURL(gatewayServer.URL))
	if err != nil {
		t.Fatalf("NewClient: %v", err)
	}

	_, _ = client.Hire(context.Background(), HireParams{
		Provider:     "did:web:acme.agency:agent",
		MaxCostCents: 100,
	})

	if !controlPlaneCalled {
		t.Error("expected control plane server to be called, but it was not")
	}
}

func TestHireWithSigningKeyAttachesSignatureHeader(t *testing.T) {
	pubKey, privKey, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatalf("keygen: %v", err)
	}

	var capturedSig, capturedTS string
	var capturedBody []byte

	cpServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		capturedSig = r.Header.Get("X-TrustPlane-Signature")
		capturedTS = r.Header.Get("X-TrustPlane-Timestamp")
		capturedBody, _ = io.ReadAll(r.Body)
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"contract_id": "signed-contract",
			"status":      "active",
		})
	}))
	defer cpServer.Close()

	gatewayServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/v1/auth/apikey-exchange" {
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(map[string]interface{}{
				"access_token": "test-token",
				"expires_in":   3600,
			})
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"did": "did:web:signed.provider",
			"control_plane": map[string]interface{}{
				"url":         cpServer.URL,
				"enforcement": "required",
				"healthy":     true,
			},
		})
	}))
	defer gatewayServer.Close()

	client, err := NewClient("test-key", "org-test",
		WithBaseURL(gatewayServer.URL),
		WithSigningKey(privKey),
	)
	if err != nil {
		t.Fatalf("NewClient: %v", err)
	}

	_, _ = client.Hire(context.Background(), HireParams{
		Provider:     "did:web:signed.provider",
		MaxCostCents: 100,
	})

	if capturedSig == "" {
		t.Fatal("expected X-TrustPlane-Signature header to be set")
	}
	if capturedTS == "" {
		t.Fatal("expected X-TrustPlane-Timestamp header to be set")
	}

	// Verify the signature: reconstruct the signing input and verify with pubKey.
	sigBytes, err := base64.StdEncoding.DecodeString(capturedSig)
	if err != nil {
		t.Fatalf("base64 decode signature: %v", err)
	}
	bodyHash := sha256.Sum256(capturedBody)
	bodyHashHex := fmt.Sprintf("%x", bodyHash)
	signingInput := fmt.Sprintf("POST./v1/hire.%s.%s", capturedTS, bodyHashHex)
	if !ed25519.Verify(pubKey, []byte(signingInput), sigBytes) {
		t.Errorf("Ed25519 signature verification failed; input=%q", signingInput)
	}

	// Signature must be a non-trivial base64 string.
	if len(strings.TrimSpace(capturedSig)) < 10 {
		t.Errorf("signature too short: %q", capturedSig)
	}
}

func TestHireWithoutSigningKeyNoSignatureHeader(t *testing.T) {
	var capturedSig string

	cpServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		capturedSig = r.Header.Get("X-TrustPlane-Signature")
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"contract_id": "unsigned-contract",
			"status":      "active",
		})
	}))
	defer cpServer.Close()

	gatewayServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/v1/auth/apikey-exchange" {
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(map[string]interface{}{
				"access_token": "test-token",
				"expires_in":   3600,
			})
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"did": "did:web:unsigned.provider",
			"control_plane": map[string]interface{}{
				"url":         cpServer.URL,
				"enforcement": "required",
				"healthy":     true,
			},
		})
	}))
	defer gatewayServer.Close()

	client, err := NewClient("test-key", "org-test", WithBaseURL(gatewayServer.URL))
	if err != nil {
		t.Fatalf("NewClient: %v", err)
	}
	_, _ = client.Hire(context.Background(), HireParams{
		Provider:     "did:web:unsigned.provider",
		MaxCostCents: 100,
	})

	if capturedSig != "" {
		t.Errorf("expected no X-TrustPlane-Signature header when no signing key configured, got %q", capturedSig)
	}
}

func TestHirePreferredEnforcementFallsBackOnError(t *testing.T) {
	// Control plane mock: always returns 500.
	cpServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusInternalServerError)
	}))
	defer cpServer.Close()

	cpURL := cpServer.URL
	directHireCalled := false

	// Gateway mock: returns preferred enforcement entry; handles direct hire.
	gatewayServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/v1/auth/apikey-exchange" {
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(map[string]interface{}{
				"access_token": "test-access-token",
				"expires_in":   3600,
			})
			return
		}
		if r.Method == "GET" {
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(map[string]interface{}{
				"did": "did:web:acme.agency:agent",
				"control_plane": map[string]interface{}{
					"url":         cpURL,
					"enforcement": "preferred",
					"healthy":     true,
				},
			})
			return
		}
		// Direct hire fallback.
		directHireCalled = true
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"contract_id": "direct-contract-456",
			"status":      "active",
		})
	}))
	defer gatewayServer.Close()

	client, err := NewClient("test-key", "org-test", WithBaseURL(gatewayServer.URL))
	if err != nil {
		t.Fatalf("NewClient: %v", err)
	}

	result, err := client.Hire(context.Background(), HireParams{
		Provider:     "did:web:acme.agency:agent",
		MaxCostCents: 100,
	})

	if err != nil {
		t.Fatalf("expected fallback to succeed, got error: %v", err)
	}
	if !directHireCalled {
		t.Error("expected direct hire fallback to be called")
	}
	if result == nil {
		t.Error("expected non-nil result from fallback")
	}
}
