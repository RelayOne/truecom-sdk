// Package main demonstrates a Stoke mission that procures a paid external
// service through TrustPlane (T-U-012).
//
// This recipe shows how a Stoke agent:
//  1. Finds a capable provider via TrustPlane discovery
//  2. Hires the provider (routes via control plane if declared)
//  3. Settles the contract after the work is done
//
// Usage:
//
//	export TRUSTPLANE_API_URL=https://api.trustplane.example.com
//	export TRUSTPLANE_API_KEY=tp_...
//	export TRUSTPLANE_ORG_ID=org_...
//	go run ./examples/stoke-procurement/buyer/
package main

import (
	"context"
	"fmt"
	"log"
	"os"

	trustplane "github.com/RelayOne/truecom-sdk-go"
)

func main() {
	apiURL := os.Getenv("TRUSTPLANE_API_URL")
	apiKey := os.Getenv("TRUSTPLANE_API_KEY")
	orgID := os.Getenv("TRUSTPLANE_ORG_ID")

	if apiKey == "" || orgID == "" {
		log.Fatal("TRUSTPLANE_API_KEY and TRUSTPLANE_ORG_ID must be set")
	}

	opts := []trustplane.Option{}
	if apiURL != "" {
		opts = append(opts, trustplane.WithBaseURL(apiURL))
	}

	client, err := trustplane.NewClient(apiKey, orgID, opts...)
	if err != nil {
		log.Fatalf("NewClient: %v", err)
	}
	ctx := context.Background()

	// ── Step 1: Find ──
	// Discover providers that offer the seo_description capability.
	fmt.Println("Step 1: Finding an SEO description provider...")

	maxPrice := int64(100) // $1.00
	providers, err := client.Find(ctx, trustplane.DiscoverySpec{
		Capability:    "seo_description",
		MaxPriceCents: &maxPrice,
		Limit:         1,
	})
	if err != nil {
		log.Fatalf("Find failed: %v", err)
	}
	if len(providers) == 0 {
		log.Fatal("No providers found for seo_description capability")
	}
	provider := providers[0]
	fmt.Printf("  Found provider: %s (trust score: %.2f, tier: %s)\n",
		provider.DID, provider.TrustScore, provider.Tier)

	// ── Step 2: Hire ──
	// Initiate a contract with the provider. TrustPlane routes via the
	// provider's control plane if one is declared (required or preferred).
	fmt.Println("Step 2: Hiring provider...")

	contract, err := client.Hire(ctx, trustplane.HireParams{
		Provider:     provider.DID,
		MaxCostCents: 100, // $1.00 budget
		Currency:     "USD",
	})
	if err != nil {
		log.Fatalf("Hire failed: %v", err)
	}
	fmt.Printf("  Contract created: %s (status: %s)\n", contract.ContractID, contract.Status)

	// ── Step 3: Settle ──
	// After the provider completes the work, settle the contract.
	fmt.Println("Step 3: Settling contract...")

	ticket, err := client.Settle(ctx, contract.ContractID)
	if err != nil {
		log.Fatalf("Settle failed: %v", err)
	}
	fmt.Printf("  Settlement ticket: %s (status: %s)\n", ticket.TicketID, ticket.Status)

	fmt.Println("\nStoke procurement mission complete.")
}
