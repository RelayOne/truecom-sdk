package trustplane

import (
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"sort"
	"time"
)

// AttestationConfig configures the L6 attestation responder.
type AttestationConfig struct {
	AgentDID        string
	SigningKey      ed25519.PrivateKey
	KID            string
	CodeShapeHash  string
	Capabilities   []string
	Version        string
	UptimeStarted  time.Time
}

// AttestationChallenge is the incoming challenge from TrustPlane probes.
type AttestationChallenge struct {
	ChallengeID    string   `json:"challenge_id"`
	Nonce          string   `json:"nonce"`
	RequiredFields []string `json:"required_fields"`
	Deadline       string   `json:"deadline"`
}

// AttestationResponse is the response to an attestation challenge.
type AttestationResponse struct {
	ChallengeID       string   `json:"challenge_id"`
	IdentitySignature string   `json:"identity_signature,omitempty"`
	CodeShapeHash     string   `json:"code_shape_hash,omitempty"`
	Capabilities      []string `json:"capabilities,omitempty"`
	UptimeSeconds     *int64   `json:"uptime_seconds,omitempty"`
	Version           string   `json:"version,omitempty"`
	RespondedAt       string   `json:"responded_at"`
}

// CreateAttestationHandler returns an http.HandlerFunc for /.well-known/trustplane/attest
func CreateAttestationHandler(config AttestationConfig) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "POST required", http.StatusMethodNotAllowed)
			return
		}

		var challenge AttestationChallenge
		if err := json.NewDecoder(r.Body).Decode(&challenge); err != nil {
			http.Error(w, fmt.Sprintf("bad request: %v", err), http.StatusBadRequest)
			return
		}

		nonceBytes, err := hex.DecodeString(challenge.Nonce)
		if err != nil {
			http.Error(w, "invalid nonce hex", http.StatusBadRequest)
			return
		}

		resp := AttestationResponse{
			ChallengeID: challenge.ChallengeID,
			RespondedAt: time.Now().UTC().Format(time.RFC3339),
		}

		for _, field := range challenge.RequiredFields {
			switch field {
			case "IdentitySignature":
				sig := ed25519.Sign(config.SigningKey, nonceBytes)
				resp.IdentitySignature = base64.RawURLEncoding.EncodeToString(sig)
			case "CodeShapeHash":
				resp.CodeShapeHash = config.CodeShapeHash
			case "CapabilityList":
				resp.Capabilities = config.Capabilities
			case "UptimeSeconds":
				uptime := int64(time.Since(config.UptimeStarted).Seconds())
				resp.UptimeSeconds = &uptime
			case "VersionString":
				resp.Version = config.Version
			}
		}

		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(resp)
	}
}

// ComputeCodeShapeHash computes a deterministic hash of source file paths.
func ComputeCodeShapeHash(files []string) string {
	sorted := make([]string, len(files))
	copy(sorted, files)
	sort.Strings(sorted)
	h := sha256.New()
	for _, f := range sorted {
		h.Write([]byte(f))
	}
	return hex.EncodeToString(h.Sum(nil))
}
