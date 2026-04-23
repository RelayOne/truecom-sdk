// Package main implements a runnable seller agent for the Stoke procurement
// recipe (TP-FINISH-004). Pairs with the buyer in ../buyer/.
//
// The seller:
//  1. Registers an SEO description capability with TrustPlane discovery
//  2. Listens for inbound work requests on /v1/work
//  3. Generates a (mock) SEO description
//  4. Returns a TaskCompletionReceipt that the buyer can verify
//
// Usage:
//
//	export TRUSTPLANE_API_URL=https://api.trustplane.example.com
//	export TRUSTPLANE_API_KEY=tp_seller_...
//	export SELLER_LISTEN_ADDR=:8080
//	go run ./examples/stoke-procurement/seller/
package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"os"
	"time"
)

type WorkRequest struct {
	ContractID  string            `json:"contract_id"`
	BuyerDID    string            `json:"buyer_did"`
	ProductData map[string]string `json:"product_data"`
}

type TaskCompletionReceipt struct {
	ContractID   string `json:"contract_id"`
	OutputHash   string `json:"output_hash"`
	Output       string `json:"output"`
	GeneratedAt  string `json:"generated_at"`
	SellerDID    string `json:"seller_did"`
	ModelVersion string `json:"model_version"`
}

func main() {
	addr := envOr("SELLER_LISTEN_ADDR", ":8080")
	sellerDID := envOr("SELLER_DID", "did:web:cloud-api.example.com")

	mux := http.NewServeMux()

	// Capability advertisement (called by TrustPlane discovery probes)
	mux.HandleFunc("/.well-known/trustplane-manifest.json", func(w http.ResponseWriter, r *http.Request) {
		manifest := map[string]any{
			"id":          sellerDID,
			"name":        "Mock SEO Description Generator",
			"version":     "1.0.0",
			"description": "Generates SEO-optimized product descriptions",
			"when_to_use": []string{
				"Need a product description with target keywords",
				"Want a 100-150 word description for an e-commerce product page",
			},
			"when_not_to_use": []string{
				"Do not use for legal copy or technical documentation",
				"Do not use for translations — use a translation service",
			},
			"capabilities": []map[string]any{
				{
					"name":              "seo_description",
					"input_schema":      map[string]any{"type": "object", "required": []string{"title", "category"}},
					"output_schema":     map[string]any{"type": "object", "required": []string{"description", "keywords"}},
					"price_per_call":    "0.50",
					"currency":          "USD",
					"max_latency_ms":    5000,
				},
			},
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(manifest)
	})

	// Liveness probe endpoint (called every 6h by TrustPlane multi-region probes)
	mux.HandleFunc("/healthz", func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte("ok"))
	})

	// Work execution endpoint
	mux.HandleFunc("/v1/work", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "POST required", http.StatusMethodNotAllowed)
			return
		}

		var req WorkRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, fmt.Sprintf("bad request: %v", err), http.StatusBadRequest)
			return
		}

		// Mock SEO generation. In production, call an LLM here (Anthropic, OpenRouter).
		title := req.ProductData["title"]
		category := req.ProductData["category"]
		description := fmt.Sprintf(
			"Discover the %s — a premium %s designed for everyday use. "+
				"Crafted with attention to detail, this %s combines style and function. "+
				"Perfect for anyone seeking quality without compromise. "+
				"Add to your collection today and experience the difference.",
			title, category, category,
		)
		keywords := []string{title, category, "premium", "quality", "everyday"}

		output := map[string]any{
			"description": description,
			"keywords":    keywords,
		}
		outputJSON, _ := json.Marshal(output)
		hash := sha256.Sum256(outputJSON)

		receipt := TaskCompletionReceipt{
			ContractID:   req.ContractID,
			OutputHash:   hex.EncodeToString(hash[:]),
			Output:       string(outputJSON),
			GeneratedAt:  time.Now().UTC().Format(time.RFC3339),
			SellerDID:    sellerDID,
			ModelVersion: "mock-seo-v1.0.0",
		}

		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(receipt)
	})

	log.Printf("Stoke procurement seller agent listening on %s (DID: %s)", addr, sellerDID)
	if err := http.ListenAndServe(addr, mux); err != nil {
		log.Fatalf("server failed: %v", err)
	}
}

func envOr(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}
