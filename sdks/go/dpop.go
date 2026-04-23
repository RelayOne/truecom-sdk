package trustplane

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"math/big"
	"time"

	"github.com/google/uuid"
)

// dpopProver generates DPoP (Demonstration of Proof-of-Possession) proofs
// using ES256 (P-256 ECDSA) signing. The proof is a compact JWT (header.payload.signature)
// built without any external JWT library.
type dpopProver struct {
	privateKey *ecdsa.PrivateKey
	keyID      string
}

// newDPoPProver generates a fresh P-256 ECDSA key pair for DPoP proofs.
func newDPoPProver() (*dpopProver, error) {
	priv, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return nil, fmt.Errorf("trustplane: failed to generate P-256 key: %w", err)
	}
	kid := uuid.New().String()
	return &dpopProver{
		privateKey: priv,
		keyID:      kid,
	}, nil
}

// newDPoPProverFromKey creates a prover from an existing P-256 ECDSA private key.
func newDPoPProverFromKey(priv *ecdsa.PrivateKey) *dpopProver {
	kid := uuid.New().String()
	return &dpopProver{
		privateKey: priv,
		keyID:      kid,
	}
}

// dpopHeader is the JOSE header for a DPoP proof JWT.
type dpopHeader struct {
	Typ string  `json:"typ"`
	Alg string  `json:"alg"`
	JWK dpopJWK `json:"jwk"`
}

// dpopJWK is a minimal JWK representation for a P-256 EC public key.
type dpopJWK struct {
	Kty string `json:"kty"`
	Crv string `json:"crv"`
	X   string `json:"x"`
	Y   string `json:"y,omitempty"`
	Kid string `json:"kid,omitempty"`
}

// dpopPayload is the JWT claims set for a DPoP proof.
type dpopPayload struct {
	JTI string `json:"jti"`
	HTM string `json:"htm"`
	HTU string `json:"htu"`
	IAT int64  `json:"iat"`
	ATH string `json:"ath,omitempty"`
}

// base64URLEncode encodes data using unpadded base64url as required by JWS.
func base64URLEncode(data []byte) string {
	return base64.RawURLEncoding.EncodeToString(data)
}

// base64URLDecode decodes unpadded base64url data.
func base64URLDecode(s string) ([]byte, error) {
	return base64.RawURLEncoding.DecodeString(s)
}

// padTo32 zero-pads a big.Int byte slice to exactly 32 bytes (P-256 field size).
func padTo32(b []byte) []byte {
	out := make([]byte, 32)
	copy(out[32-len(b):], b)
	return out
}

// GenerateProof creates a DPoP proof JWT for the given HTTP method and URL.
// The proof binds the request to the key holder and includes a unique JTI
// and the current timestamp to prevent replay.
// Uses ES256 (ECDSA with P-256 and SHA-256) as required by the TrustPlane gateway.
// When accessToken is non-empty, the proof includes an ath claim (base64url of
// SHA-256 of the access token) binding the proof to that token.
func (d *dpopProver) GenerateProof(method, url, accessToken string) (string, error) {
	if method == "" {
		return "", fmt.Errorf("trustplane: DPoP method must not be empty")
	}
	if url == "" {
		return "", fmt.Errorf("trustplane: DPoP URL must not be empty")
	}

	header := dpopHeader{
		Typ: "dpop+jwt",
		Alg: "ES256",
		JWK: dpopJWK{
			Kty: "EC",
			Crv: "P-256",
			X:   base64URLEncode(padTo32(d.privateKey.PublicKey.X.Bytes())),
			Y:   base64URLEncode(padTo32(d.privateKey.PublicKey.Y.Bytes())),
			Kid: d.keyID,
		},
	}

	payload := dpopPayload{
		JTI: uuid.New().String(),
		HTM: method,
		HTU: url,
		IAT: time.Now().Unix(),
	}

	if accessToken != "" {
		hash := sha256.Sum256([]byte(accessToken))
		payload.ATH = base64URLEncode(hash[:])
	}

	headerJSON, err := json.Marshal(header)
	if err != nil {
		return "", fmt.Errorf("trustplane: failed to marshal DPoP header: %w", err)
	}
	payloadJSON, err := json.Marshal(payload)
	if err != nil {
		return "", fmt.Errorf("trustplane: failed to marshal DPoP payload: %w", err)
	}

	signingInput := base64URLEncode(headerJSON) + "." + base64URLEncode(payloadJSON)

	hash := sha256.Sum256([]byte(signingInput))
	r, s, err := ecdsa.Sign(rand.Reader, d.privateKey, hash[:])
	if err != nil {
		return "", fmt.Errorf("trustplane: failed to sign DPoP proof: %w", err)
	}

	// ES256 signature format: fixed-size r||s (32 bytes each for P-256).
	sig := make([]byte, 64)
	copy(sig[32-len(r.Bytes()):32], r.Bytes())
	copy(sig[64-len(s.Bytes()):64], s.Bytes())

	return signingInput + "." + base64URLEncode(sig), nil
}

// VerifyDPoPProof verifies a DPoP proof JWT. It extracts the public key from
// the embedded JWK header and checks the ES256 signature, returning the parsed
// payload. This is useful for server-side verification and testing.
func VerifyDPoPProof(proof string) (*dpopPayload, *dpopJWK, error) {
	parts := splitJWT(proof)
	if len(parts) != 3 {
		return nil, nil, fmt.Errorf("trustplane: invalid DPoP proof: expected 3 parts, got %d", len(parts))
	}

	headerBytes, err := base64URLDecode(parts[0])
	if err != nil {
		return nil, nil, fmt.Errorf("trustplane: failed to decode DPoP header: %w", err)
	}
	payloadBytes, err := base64URLDecode(parts[1])
	if err != nil {
		return nil, nil, fmt.Errorf("trustplane: failed to decode DPoP payload: %w", err)
	}
	sigBytes, err := base64URLDecode(parts[2])
	if err != nil {
		return nil, nil, fmt.Errorf("trustplane: failed to decode DPoP signature: %w", err)
	}

	var header dpopHeader
	if err := json.Unmarshal(headerBytes, &header); err != nil {
		return nil, nil, fmt.Errorf("trustplane: failed to parse DPoP header: %w", err)
	}
	if header.Typ != "dpop+jwt" {
		return nil, nil, fmt.Errorf("trustplane: invalid DPoP typ: %s", header.Typ)
	}
	if header.Alg != "ES256" {
		return nil, nil, fmt.Errorf("trustplane: unsupported DPoP alg: %s", header.Alg)
	}
	if header.JWK.Kty != "EC" || header.JWK.Crv != "P-256" {
		return nil, nil, fmt.Errorf("trustplane: unsupported key type: %s/%s", header.JWK.Kty, header.JWK.Crv)
	}

	xBytes, err := base64URLDecode(header.JWK.X)
	if err != nil {
		return nil, nil, fmt.Errorf("trustplane: failed to decode public key X: %w", err)
	}
	yBytes, err := base64URLDecode(header.JWK.Y)
	if err != nil {
		return nil, nil, fmt.Errorf("trustplane: failed to decode public key Y: %w", err)
	}

	pubKey := &ecdsa.PublicKey{
		Curve: elliptic.P256(),
		X:     new(big.Int).SetBytes(xBytes),
		Y:     new(big.Int).SetBytes(yBytes),
	}

	// ES256 signature is fixed-size r||s (32 bytes each for P-256).
	if len(sigBytes) != 64 {
		return nil, nil, fmt.Errorf("trustplane: DPoP signature verification failed")
	}
	r := new(big.Int).SetBytes(sigBytes[:32])
	s := new(big.Int).SetBytes(sigBytes[32:])

	signingInput := parts[0] + "." + parts[1]
	hash := sha256.Sum256([]byte(signingInput))

	if !ecdsa.Verify(pubKey, hash[:], r, s) {
		return nil, nil, fmt.Errorf("trustplane: DPoP signature verification failed")
	}

	var payload dpopPayload
	if err := json.Unmarshal(payloadBytes, &payload); err != nil {
		return nil, nil, fmt.Errorf("trustplane: failed to parse DPoP payload: %w", err)
	}

	return &payload, &header.JWK, nil
}

// splitJWT splits a compact JWT into its dot-separated parts.
func splitJWT(token string) []string {
	var parts []string
	start := 0
	for i := 0; i < len(token); i++ {
		if token[i] == '.' {
			parts = append(parts, token[start:i])
			start = i + 1
		}
	}
	parts = append(parts, token[start:])
	return parts
}
