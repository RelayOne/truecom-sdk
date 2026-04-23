package trustplane

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"encoding/json"
	"strings"
	"testing"
	"time"
)

func TestDPoPProver_GenerateAndVerify(t *testing.T) {
	prover, err := newDPoPProver()
	if err != nil {
		t.Fatalf("newDPoPProver: %v", err)
	}

	proof, err := prover.GenerateProof("POST", "https://api.trustplane.com/v1/pay", "")
	if err != nil {
		t.Fatalf("GenerateProof: %v", err)
	}

	// Proof should have 3 base64url-encoded parts.
	jwtParts := splitJWT(proof)
	if len(jwtParts) != 3 {
		t.Fatalf("expected 3 parts, got %d", len(jwtParts))
	}

	// Verify the proof.
	payload, jwk, err := VerifyDPoPProof(proof)
	if err != nil {
		t.Fatalf("VerifyDPoPProof: %v", err)
	}

	if payload.HTM != "POST" {
		t.Errorf("expected HTM=POST, got %s", payload.HTM)
	}
	if payload.HTU != "https://api.trustplane.com/v1/pay" {
		t.Errorf("expected HTU=https://api.trustplane.com/v1/pay, got %s", payload.HTU)
	}
	if payload.JTI == "" {
		t.Error("JTI should not be empty")
	}
	if payload.IAT == 0 {
		t.Error("IAT should not be zero")
	}
	// IAT should be recent (within last 10 seconds).
	if time.Now().Unix()-payload.IAT > 10 {
		t.Error("IAT is too far in the past")
	}
	if jwk.Kty != "EC" {
		t.Errorf("expected kty=EC, got %s", jwk.Kty)
	}
	if jwk.Crv != "P-256" {
		t.Errorf("expected crv=P-256, got %s", jwk.Crv)
	}
}

func TestDPoPProver_FromExistingKey(t *testing.T) {
	priv, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatalf("GenerateKey: %v", err)
	}

	prover := newDPoPProverFromKey(priv)
	proof, err := prover.GenerateProof("GET", "https://example.com/test", "")
	if err != nil {
		t.Fatalf("GenerateProof: %v", err)
	}

	payload, _, err := VerifyDPoPProof(proof)
	if err != nil {
		t.Fatalf("VerifyDPoPProof: %v", err)
	}
	if payload.HTM != "GET" {
		t.Errorf("expected HTM=GET, got %s", payload.HTM)
	}
}

func TestDPoPProver_UniqueJTI(t *testing.T) {
	prover, err := newDPoPProver()
	if err != nil {
		t.Fatalf("newDPoPProver: %v", err)
	}

	proof1, _ := prover.GenerateProof("GET", "https://example.com", "")
	proof2, _ := prover.GenerateProof("GET", "https://example.com", "")

	p1, _, _ := VerifyDPoPProof(proof1)
	p2, _, _ := VerifyDPoPProof(proof2)

	if p1.JTI == p2.JTI {
		t.Error("two proofs should have different JTI values")
	}
}

func TestDPoPProver_EmptyMethod(t *testing.T) {
	prover, _ := newDPoPProver()
	_, err := prover.GenerateProof("", "https://example.com", "")
	if err == nil {
		t.Error("expected error for empty method")
	}
}

func TestDPoPProver_EmptyURL(t *testing.T) {
	prover, _ := newDPoPProver()
	_, err := prover.GenerateProof("GET", "", "")
	if err == nil {
		t.Error("expected error for empty URL")
	}
}

func TestVerifyDPoPProof_InvalidFormat(t *testing.T) {
	_, _, err := VerifyDPoPProof("not.a.valid.jwt.token")
	if err == nil {
		t.Error("expected error for invalid format")
	}
}

func TestVerifyDPoPProof_TamperedSignature(t *testing.T) {
	prover, _ := newDPoPProver()
	proof, _ := prover.GenerateProof("GET", "https://example.com", "")

	// Tamper with the signature (last part).
	jwtParts := splitJWT(proof)
	// Flip a character in the signature.
	sig := []byte(jwtParts[2])
	if sig[0] == 'A' {
		sig[0] = 'B'
	} else {
		sig[0] = 'A'
	}
	jwtParts[2] = string(sig)
	tampered := strings.Join(jwtParts, ".")

	_, _, err := VerifyDPoPProof(tampered)
	if err == nil {
		t.Error("expected error for tampered signature")
	}
	if !strings.Contains(err.Error(), "verification failed") {
		t.Errorf("expected verification failed error, got: %v", err)
	}
}

func TestVerifyDPoPProof_TamperedPayload(t *testing.T) {
	prover, _ := newDPoPProver()
	proof, _ := prover.GenerateProof("GET", "https://example.com", "")

	jwtParts := splitJWT(proof)

	// Decode payload, modify it, re-encode.
	payloadBytes, _ := base64URLDecode(jwtParts[1])
	var payload dpopPayload
	json.Unmarshal(payloadBytes, &payload)
	payload.HTM = "DELETE" // tamper
	newPayload, _ := json.Marshal(payload)
	jwtParts[1] = base64URLEncode(newPayload)

	tampered := strings.Join(jwtParts, ".")
	_, _, err := VerifyDPoPProof(tampered)
	if err == nil {
		t.Error("expected error for tampered payload")
	}
}

func TestVerifyDPoPProof_WrongAlgorithm(t *testing.T) {
	// Construct a proof with wrong algorithm header.
	header := dpopHeader{
		Typ: "dpop+jwt",
		Alg: "RS256", // wrong
		JWK: dpopJWK{Kty: "EC", Crv: "P-256", X: "AAAA", Y: "BBBB"},
	}
	payload := dpopPayload{JTI: "test", HTM: "GET", HTU: "https://example.com", IAT: time.Now().Unix()}

	hBytes, _ := json.Marshal(header)
	pBytes, _ := json.Marshal(payload)
	fake := base64URLEncode(hBytes) + "." + base64URLEncode(pBytes) + "." + base64URLEncode([]byte("fakesig"))

	_, _, err := VerifyDPoPProof(fake)
	if err == nil {
		t.Error("expected error for wrong algorithm")
	}
	if !strings.Contains(err.Error(), "unsupported DPoP alg") {
		t.Errorf("expected alg error, got: %v", err)
	}
}
