"""DPoP (Demonstrating Proof-of-Possession) proof generation per RFC 9449.

Uses P-256 ECDSA signing via the ``cryptography`` library and produces compact JWTs
with the header ``{"typ":"dpop+jwt","alg":"ES256","jwk":{...}}``.
"""

from __future__ import annotations

import base64
import hashlib
import json
import time
import uuid

from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.ec import (
    EllipticCurvePublicNumbers,
    SECP256R1,
)
from cryptography.hazmat.primitives.asymmetric.utils import (
    decode_dss_signature,
    encode_dss_signature,
)


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(s: str) -> bytes:
    padding = 4 - len(s) % 4
    if padding != 4:
        s += "=" * padding
    return base64.urlsafe_b64decode(s)


def generate_keypair() -> ec.EllipticCurvePrivateKey:
    """Generate a fresh P-256 (SECP256R1) private key."""
    return ec.generate_private_key(ec.SECP256R1())


def public_key_jwk(private_key: ec.EllipticCurvePrivateKey) -> dict[str, str]:
    """Return the public JWK dict for a P-256 private key."""
    pub = private_key.public_key()
    pub_numbers = pub.public_numbers()
    x = _b64url(pub_numbers.x.to_bytes(32, "big"))
    y = _b64url(pub_numbers.y.to_bytes(32, "big"))
    return {"kty": "EC", "crv": "P-256", "x": x, "y": y}


def create_dpop_proof(
    private_key: ec.EllipticCurvePrivateKey,
    http_method: str,
    http_url: str,
    access_token: str | None = None,
    nonce: str | None = None,
) -> str:
    """Create a DPoP proof JWT per RFC 9449.

    Parameters
    ----------
    private_key:
        The P-256 signing key.
    http_method:
        HTTP method (e.g. ``POST``).
    http_url:
        The full request URL.
    access_token:
        If present the ``ath`` (access-token hash) claim is included.
    nonce:
        Server-supplied nonce if any.

    Returns
    -------
    str
        Compact JWS (header.payload.signature).
    """
    jwk = public_key_jwk(private_key)

    header = {
        "typ": "dpop+jwt",
        "alg": "ES256",
        "jwk": jwk,
    }

    payload: dict[str, object] = {
        "jti": str(uuid.uuid4()),
        "htm": http_method.upper(),
        "htu": http_url,
        "iat": int(time.time()),
    }

    if access_token is not None:
        token_hash = hashlib.sha256(access_token.encode("ascii")).digest()
        payload["ath"] = _b64url(token_hash)

    if nonce is not None:
        payload["nonce"] = nonce

    header_b64 = _b64url(json.dumps(header, separators=(",", ":")).encode())
    payload_b64 = _b64url(json.dumps(payload, separators=(",", ":")).encode())

    signing_input_bytes = f"{header_b64}.{payload_b64}".encode("ascii")
    # ECDSA with SHA-256 returns DER-encoded signature; convert to fixed-size R||S
    der_sig = private_key.sign(signing_input_bytes, ec.ECDSA(hashes.SHA256()))
    r, s = decode_dss_signature(der_sig)
    sig = r.to_bytes(32, "big") + s.to_bytes(32, "big")

    return f"{header_b64}.{payload_b64}.{_b64url(sig)}"


def verify_dpop_proof(
    proof: str,
    expected_method: str,
    expected_url: str,
    access_token: str | None = None,
    max_age: int = 300,
) -> dict:
    """Verify a DPoP proof JWT and return the decoded payload.

    Raises ``ValueError`` on any verification failure.
    """
    parts = proof.split(".")
    if len(parts) != 3:
        raise ValueError("DPoP proof must have 3 parts")

    header = json.loads(_b64url_decode(parts[0]))
    payload = json.loads(_b64url_decode(parts[1]))

    # Header checks
    if header.get("typ") != "dpop+jwt":
        raise ValueError("Invalid typ")
    if header.get("alg") != "ES256":
        raise ValueError("Invalid alg")
    jwk = header.get("jwk")
    if not jwk or jwk.get("kty") != "EC" or jwk.get("crv") != "P-256":
        raise ValueError("Invalid JWK in header")

    # Reconstruct P-256 public key from x, y coordinates
    x_int = int.from_bytes(_b64url_decode(jwk["x"]), "big")
    y_int = int.from_bytes(_b64url_decode(jwk["y"]), "big")
    pub_key = EllipticCurvePublicNumbers(x_int, y_int, SECP256R1()).public_key()

    # Convert R||S signature back to DER and verify
    sig_bytes = _b64url_decode(parts[2])
    r = int.from_bytes(sig_bytes[:32], "big")
    s = int.from_bytes(sig_bytes[32:], "big")
    der_sig = encode_dss_signature(r, s)
    signing_input = f"{parts[0]}.{parts[1]}".encode("ascii")
    try:
        pub_key.verify(der_sig, signing_input, ec.ECDSA(hashes.SHA256()))
    except Exception as exc:
        raise ValueError(f"Signature verification failed: {exc}") from exc

    # Payload checks
    if payload.get("htm", "").upper() != expected_method.upper():
        raise ValueError(f"htm mismatch: expected {expected_method}")
    if payload.get("htu") != expected_url:
        raise ValueError(f"htu mismatch: expected {expected_url}")

    iat = payload.get("iat")
    if iat is None:
        raise ValueError("Missing iat")
    if abs(time.time() - iat) > max_age:
        raise ValueError("Proof expired or too far in the future")

    if access_token is not None:
        expected_ath = _b64url(hashlib.sha256(access_token.encode("ascii")).digest())
        if payload.get("ath") != expected_ath:
            raise ValueError("ath mismatch")

    return payload
