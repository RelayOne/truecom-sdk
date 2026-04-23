"""Tests for DPoP proof generation, signature verification, and claim validation."""

from __future__ import annotations

import base64
import hashlib
import json
import time

import pytest

from trustplane.dpop import (
    _b64url,
    _b64url_decode,
    create_dpop_proof,
    generate_keypair,
    public_key_jwk,
    verify_dpop_proof,
)


class TestKeyGeneration:
    def test_generate_keypair_returns_private_key(self):
        key = generate_keypair()
        assert key is not None

    def test_public_key_jwk_format(self):
        key = generate_keypair()
        jwk = public_key_jwk(key)
        assert jwk["kty"] == "EC"
        assert jwk["crv"] == "P-256"
        assert "x" in jwk
        assert "y" in jwk
        # x and y should be base64url-encoded 32-byte big-endian integers
        assert len(_b64url_decode(jwk["x"])) == 32
        assert len(_b64url_decode(jwk["y"])) == 32


class TestDPopProofGeneration:
    def test_basic_proof_structure(self):
        key = generate_keypair()
        proof = create_dpop_proof(key, "POST", "https://api.example.com/v1/pay")
        parts = proof.split(".")
        assert len(parts) == 3

        header = json.loads(_b64url_decode(parts[0]))
        assert header["typ"] == "dpop+jwt"
        assert header["alg"] == "ES256"
        assert header["jwk"]["kty"] == "EC"
        assert header["jwk"]["crv"] == "P-256"

    def test_payload_claims(self):
        key = generate_keypair()
        proof = create_dpop_proof(key, "GET", "https://api.example.com/v1/ids")
        parts = proof.split(".")
        payload = json.loads(_b64url_decode(parts[1]))

        assert payload["htm"] == "GET"
        assert payload["htu"] == "https://api.example.com/v1/ids"
        assert "jti" in payload
        assert "iat" in payload
        assert abs(payload["iat"] - time.time()) < 5

    def test_ath_included_when_proof_carries_bound_credential(self):
        key = generate_keypair()
        bound_credential = "dpop-bound-credential-fixture"
        proof = create_dpop_proof(key, "POST", "https://api.example.com/v1/pay", access_token=bound_credential)
        parts = proof.split(".")
        payload = json.loads(_b64url_decode(parts[1]))

        expected_ath = _b64url(hashlib.sha256(bound_credential.encode("ascii")).digest())
        assert payload["ath"] == expected_ath

    def test_no_ath_without_token(self):
        key = generate_keypair()
        proof = create_dpop_proof(key, "POST", "https://api.example.com/v1/pay")
        parts = proof.split(".")
        payload = json.loads(_b64url_decode(parts[1]))
        assert "ath" not in payload

    def test_nonce_included(self):
        key = generate_keypair()
        proof = create_dpop_proof(
            key, "POST", "https://api.example.com/v1/pay", nonce="server-nonce-123"
        )
        parts = proof.split(".")
        payload = json.loads(_b64url_decode(parts[1]))
        assert payload["nonce"] == "server-nonce-123"


class TestDPopVerification:
    def test_roundtrip_verify(self):
        key = generate_keypair()
        url = "https://api.example.com/v1/pay"
        token = "tok-xyz"
        proof = create_dpop_proof(key, "POST", url, access_token=token)
        payload = verify_dpop_proof(proof, "POST", url, access_token=token)
        assert payload["htm"] == "POST"
        assert payload["htu"] == url

    def test_wrong_method_fails(self):
        key = generate_keypair()
        url = "https://api.example.com/v1/pay"
        proof = create_dpop_proof(key, "POST", url)
        with pytest.raises(ValueError, match="htm mismatch"):
            verify_dpop_proof(proof, "GET", url)

    def test_wrong_url_fails(self):
        key = generate_keypair()
        proof = create_dpop_proof(key, "POST", "https://api.example.com/v1/pay")
        with pytest.raises(ValueError, match="htu mismatch"):
            verify_dpop_proof(proof, "POST", "https://other.example.com/v1/pay")

    def test_wrong_token_fails(self):
        key = generate_keypair()
        url = "https://api.example.com/v1/pay"
        proof = create_dpop_proof(key, "POST", url, access_token="token-a")
        with pytest.raises(ValueError, match="ath mismatch"):
            verify_dpop_proof(proof, "POST", url, access_token="token-b")

    def test_tampered_signature_fails(self):
        key = generate_keypair()
        url = "https://api.example.com/v1/pay"
        proof = create_dpop_proof(key, "POST", url)
        parts = proof.split(".")
        # Flip a byte in the signature
        sig = _b64url_decode(parts[2])
        tampered = bytes([sig[0] ^ 0xFF]) + sig[1:]
        bad_proof = f"{parts[0]}.{parts[1]}.{_b64url(tampered)}"
        with pytest.raises(ValueError, match="Signature verification failed"):
            verify_dpop_proof(bad_proof, "POST", url)

    def test_malformed_proof_rejected(self):
        with pytest.raises(ValueError, match="3 parts"):
            verify_dpop_proof("only.two", "GET", "https://example.com")
