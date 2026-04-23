package trustplane

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"sort"
)

// AuditClient provides operations for querying and verifying the
// hash-chained append-only audit ledger.
type AuditClient struct {
	http *httpClient
}

// GetEntry retrieves a single audit entry by ID.
func (c *AuditClient) GetEntry(ctx context.Context, entryID string) (*AuditEntry, error) {
	if entryID == "" {
		return nil, fmt.Errorf("trustplane: entryID must not be empty")
	}

	var entry AuditEntry
	err := c.http.do(ctx, &request{
		method: "GET",
		path:   "/v1/audit/entries/" + entryID,
	}, &entry)
	if err != nil {
		return nil, err
	}
	return &entry, nil
}

// ListEntries returns a paginated list of audit entries, optionally
// filtered by transaction ID or agent ID.
func (c *AuditClient) ListEntries(ctx context.Context, params *AuditListParams) (*PaginatedList[AuditEntry], error) {
	query := make(map[string]string)
	if params != nil {
		if params.Limit > 0 {
			query["limit"] = fmt.Sprintf("%d", params.Limit)
		}
		if params.Cursor != "" {
			query["cursor"] = params.Cursor
		}
		if params.TransactionID != "" {
			query["transaction_id"] = params.TransactionID
		}
		if params.AgentID != "" {
			query["agent_id"] = params.AgentID
		}
		if params.Action != "" {
			query["action"] = params.Action
		}
	}

	var list PaginatedList[AuditEntry]
	err := c.http.do(ctx, &request{
		method: "GET",
		path:   "/v1/audit/entries",
		query:  query,
	}, &list)
	if err != nil {
		return nil, err
	}
	return &list, nil
}

// AuditListParams extends ListParams with audit-specific filters.
type AuditListParams struct {
	ListParams
	// TransactionID filters entries to a specific transaction.
	TransactionID string
	// AgentID filters entries to a specific agent.
	AgentID string
	// Action filters entries to a specific action type.
	Action string
}

// GetReceipt retrieves a verifiable receipt for a transaction.
func (c *AuditClient) GetReceipt(ctx context.Context, transactionID string) (*AuditEntry, error) {
	if transactionID == "" {
		return nil, fmt.Errorf("trustplane: transactionID must not be empty")
	}

	var entry AuditEntry
	err := c.http.do(ctx, &request{
		method: "GET",
		path:   "/v1/audit/receipts/" + transactionID,
	}, &entry)
	if err != nil {
		return nil, err
	}
	return &entry, nil
}

// MerkleProof is a server-returned proof that an audit entry is included
// in a Merkle tree anchored at a known root.
type MerkleProof struct {
	// EntryID is the audit entry being proved.
	EntryID string `json:"entry_id"`
	// EntryHash is the hash of the entry (leaf).
	EntryHash string `json:"entry_hash"`
	// MerkleRoot is the root hash of the anchored tree.
	MerkleRoot string `json:"merkle_root"`
	// Proof is the list of sibling hashes from leaf to root.
	Proof []ProofNode `json:"proof"`
}

// ProofNode is a single node in a Merkle inclusion proof.
type ProofNode struct {
	// Hash is the sibling hash at this level.
	Hash string `json:"hash"`
	// Position is "left" or "right", indicating which side the sibling sits on.
	Position string `json:"position"`
}

// GetMerkleProof retrieves the Merkle inclusion proof for an audit entry.
func (c *AuditClient) GetMerkleProof(ctx context.Context, entryID string) (*MerkleProof, error) {
	if entryID == "" {
		return nil, fmt.Errorf("trustplane: entryID must not be empty")
	}

	var proof MerkleProof
	err := c.http.do(ctx, &request{
		method: "GET",
		path:   "/v1/audit/entries/" + entryID + "/proof",
	}, &proof)
	if err != nil {
		return nil, err
	}
	return &proof, nil
}

// VerifyChain verifies the hash-chain integrity of a sequence of audit
// entries. It returns nil if the chain is valid, or an error describing
// the first broken link.
//
// Entries are sorted by timestamp before verification. Each entry's Hash
// must equal SHA-256(PreviousHash || canonical(entry)) and its
// PreviousHash must match the preceding entry's Hash.
func VerifyChain(entries []AuditEntry) error {
	if len(entries) == 0 {
		return nil
	}

	// Sort by timestamp to ensure correct ordering.
	sorted := make([]AuditEntry, len(entries))
	copy(sorted, entries)
	sort.Slice(sorted, func(i, j int) bool {
		return sorted[i].Timestamp.Before(sorted[j].Timestamp)
	})

	for i, entry := range sorted {
		// Verify the hash of each entry.
		expectedHash := computeEntryHash(entry)
		if entry.Hash != expectedHash {
			return fmt.Errorf(
				"trustplane: hash mismatch at entry %s (index %d): expected %s, got %s",
				entry.ID, i, expectedHash, entry.Hash,
			)
		}

		// Verify chain linkage (skip first entry which has no predecessor).
		if i > 0 {
			if entry.PreviousHash != sorted[i-1].Hash {
				return fmt.Errorf(
					"trustplane: chain broken at entry %s (index %d): previous_hash %s != preceding hash %s",
					entry.ID, i, entry.PreviousHash, sorted[i-1].Hash,
				)
			}
		}
	}
	return nil
}

// computeEntryHash computes SHA-256(previous_hash || canonical_json(entry))
// for chain verification. The canonical form includes the entry's core
// fields in a deterministic order.
func computeEntryHash(entry AuditEntry) string {
	canonical := struct {
		PreviousHash  string         `json:"previous_hash"`
		TransactionID string         `json:"transaction_id"`
		AgentID       string         `json:"agent_id"`
		Action        string         `json:"action"`
		Details       map[string]any `json:"details"`
		Timestamp     string         `json:"timestamp"`
	}{
		PreviousHash:  entry.PreviousHash,
		TransactionID: entry.TransactionID,
		AgentID:       entry.AgentID,
		Action:        entry.Action,
		Details:       entry.Details,
		Timestamp:     entry.Timestamp.UTC().Format("2006-01-02T15:04:05Z"),
	}

	data, err := json.Marshal(canonical)
	if err != nil {
		return ""
	}
	h := sha256.Sum256(data)
	return hex.EncodeToString(h[:])
}

// VerifyMerkleProof verifies a Merkle inclusion proof. It checks that starting
// from the entry hash and combining with the proof path siblings, the
// computed root matches the expected MerkleRoot.
func VerifyMerkleProof(proof *MerkleProof) error {
	if proof == nil {
		return fmt.Errorf("trustplane: proof must not be nil")
	}

	currentHash, err := hex.DecodeString(proof.EntryHash)
	if err != nil {
		return fmt.Errorf("trustplane: invalid entry hash: %w", err)
	}

	for i, node := range proof.Proof {
		siblingHash, err := hex.DecodeString(node.Hash)
		if err != nil {
			return fmt.Errorf("trustplane: invalid proof node hash at index %d: %w", i, err)
		}

		var combined []byte
		switch node.Position {
		case "left":
			combined = append(siblingHash, currentHash...)
		case "right":
			combined = append(currentHash, siblingHash...)
		default:
			return fmt.Errorf("trustplane: invalid proof node position at index %d: %s", i, node.Position)
		}

		h := sha256.Sum256(combined)
		currentHash = h[:]
	}

	computedRoot := hex.EncodeToString(currentHash)
	if computedRoot != proof.MerkleRoot {
		return fmt.Errorf(
			"trustplane: merkle proof verification failed: computed root %s != expected %s",
			computedRoot, proof.MerkleRoot,
		)
	}
	return nil
}

// ExportParams holds parameters for compliance export requests.
type ExportParams struct {
	// Format is the export format: "soc2", "pci-dss", "eu-ai-act", "gdpr".
	Format string `json:"format"`
	// StartDate is the beginning of the export window (RFC 3339).
	StartDate string `json:"start_date,omitempty"`
	// EndDate is the end of the export window (RFC 3339).
	EndDate string `json:"end_date,omitempty"`
}

// ExportResult holds the outcome of a compliance export.
type ExportResult struct {
	// ExportID is the identifier for the generated export.
	ExportID string `json:"export_id"`
	// Format is the format that was requested.
	Format string `json:"format"`
	// URL is a pre-signed URL to download the export.
	URL string `json:"url"`
	// ExpiresAt is when the download URL expires.
	ExpiresAt string `json:"expires_at"`
}

// Export generates a compliance export in the specified format.
func (c *AuditClient) Export(ctx context.Context, params *ExportParams) (*ExportResult, error) {
	if params == nil {
		return nil, fmt.Errorf("trustplane: ExportParams must not be nil")
	}
	if params.Format == "" {
		return nil, fmt.Errorf("trustplane: export format must not be empty")
	}

	var result ExportResult
	err := c.http.do(ctx, &request{
		method: "POST",
		path:   "/v1/audit/exports",
		body:   params,
	}, &result)
	if err != nil {
		return nil, err
	}
	return &result, nil
}
