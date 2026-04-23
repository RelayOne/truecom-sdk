// Package main demonstrates basic usage of the TrustPlane Go SDK.
//
// Set environment variables before running:
//
//	export TRUSTPLANE_API_KEY=tp_key_...
//	export TRUSTPLANE_ORG_ID=org_...
//	go run .
package main

import (
	"context"
	"fmt"
	"log"
	"os"
	"time"

	trustplane "github.com/RelayOne/truecom-sdk-go"
)

func main() {
	apiKey := os.Getenv("TRUSTPLANE_API_KEY")
	if apiKey == "" {
		log.Fatal("TRUSTPLANE_API_KEY is required")
	}
	orgID := os.Getenv("TRUSTPLANE_ORG_ID")
	if orgID == "" {
		log.Fatal("TRUSTPLANE_ORG_ID is required")
	}

	// Create the client. All sub-clients are initialised automatically.
	client, err := trustplane.NewClient(apiKey, orgID,
		trustplane.WithTimeout(15*time.Second),
	)
	if err != nil {
		log.Fatalf("failed to create client: %v", err)
	}

	ctx := context.Background()

	// --- 1. Identity: authenticate the agent ---
	fmt.Println("=== Identifying agent ===")
	identity, err := client.Identity.Identify(ctx, &trustplane.IdentifyRequest{
		AgentName:    "example-shopping-agent",
		Capabilities: []string{"payment:create", "audit:read"},
	})
	if err != nil {
		log.Fatalf("identify failed: %v", err)
	}
	fmt.Printf("Agent ID: %s\n", identity.AgentID)
	fmt.Printf("Org ID:   %s\n", identity.OrgID)
	fmt.Printf("Expires:  %s\n", identity.ExpiresAt.Format(time.RFC3339))

	// --- 2. Payment: make a payment ---
	fmt.Println("\n=== Making payment ===")
	settlement, err := client.Pay.Pay(ctx, &trustplane.PaymentIntent{
		Amount:      "12.50",
		Currency:    "USD",
		Recipient:   "agent_vendor_api_service",
		Description: "API access fee for data retrieval",
		Metadata: map[string]string{
			"task_id": "task_001",
		},
	})
	if err != nil {
		// Handle specific error types.
		switch e := err.(type) {
		case *trustplane.ApprovalRequiredError:
			fmt.Printf("Approval required (id=%s). Waiting for human review...\n", e.ApprovalID)
			// In production, you would poll or use a webhook.
			return
		case *trustplane.PolicyDeniedError:
			fmt.Printf("Policy denied: %v\n", e.DenialReasons)
			return
		case *trustplane.RateLimitError:
			fmt.Printf("Rate limited. Retry after %s\n", e.RetryAfter)
			return
		default:
			log.Fatalf("payment failed: %v", err)
		}
	}
	fmt.Printf("Transaction: %s\n", settlement.TransactionID)
	fmt.Printf("Status:      %s\n", settlement.Status)
	fmt.Printf("Rail:        %s\n", settlement.Rail)

	// --- 3. Audit: get a verifiable receipt ---
	fmt.Println("\n=== Fetching audit receipt ===")
	receipt, err := client.Audit.GetReceipt(ctx, settlement.TransactionID)
	if err != nil {
		log.Fatalf("get receipt failed: %v", err)
	}
	fmt.Printf("Entry ID:      %s\n", receipt.ID)
	fmt.Printf("Action:        %s\n", receipt.Action)
	fmt.Printf("Hash:          %s\n", receipt.Hash)
	fmt.Printf("Previous Hash: %s\n", receipt.PreviousHash)

	// --- 4. Registry: discover other agents ---
	fmt.Println("\n=== Searching registry ===")
	results, err := client.Registry.Search(ctx, &trustplane.SearchParams{
		Capability: "data:provide",
		Status:     "active",
		ListParams: trustplane.ListParams{Limit: 5},
	})
	if err != nil {
		log.Fatalf("registry search failed: %v", err)
	}
	fmt.Printf("Found %d agents\n", len(results.Data))
	for _, entry := range results.Data {
		fmt.Printf("  - %s (%s): %s\n", entry.Name, entry.AgentID, entry.Endpoint)
	}

	// --- 5. Reputation: check agent reputation ---
	fmt.Println("\n=== Checking reputation ===")
	score, err := client.Reputation.GetScore(ctx, identity.AgentID)
	if err != nil {
		log.Fatalf("get reputation failed: %v", err)
	}
	fmt.Printf("Score: %.2f (based on %d transactions)\n", score.Score, score.TransactionCount)
	for factor, value := range score.Factors {
		fmt.Printf("  %s: %.2f\n", factor, value)
	}

	// --- 6. Delegation: create a delegation token ---
	fmt.Println("\n=== Creating delegation ===")
	token, err := client.Delegation.Create(ctx, &trustplane.CreateDelegationRequest{
		Subject:    "agent_sub_worker_001",
		Scopes:     []string{"payment:create"},
		TTLSeconds: 3600,
	})
	if err != nil {
		log.Fatalf("create delegation failed: %v", err)
	}
	fmt.Printf("Delegation ID: %s\n", token.ID)
	fmt.Printf("Subject:       %s\n", token.Subject)
	fmt.Printf("Scopes:        %v\n", token.Scopes)
	fmt.Printf("Expires:       %s\n", token.ExpiresAt.Format(time.RFC3339))

	fmt.Println("\nDone!")
}
