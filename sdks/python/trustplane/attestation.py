"""TrustPlane L6 Attestation Responder (T-11.3).

Creates an attestation response handler for TrustPlane continuous attestation
challenges. Mount at ``/.well-known/trustplane/attest`` on your agent's HTTP
server.

Example::

    from trustplane.attestation import create_attestation_handler

    handler = create_attestation_handler(
        agent_did="did:web:my-agent.example.com",
        signing_key=my_ed25519_private_key,
        kid="key-1",
        code_shape_hash=compute_code_shape_hash(["main.py", "lib.py"]),
        capabilities=["seo_description", "translation"],
        version="1.0.0",
        uptime_started_at=datetime.now(timezone.utc),
    )
"""

from __future__ import annotations

import hashlib
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional


@dataclass
class AttestationConfig:
    agent_did: str
    signing_key: bytes
    kid: str
    code_shape_hash: str
    capabilities: List[str]
    version: str
    uptime_started_at: datetime


@dataclass
class AttestationChallenge:
    challenge_id: str
    nonce: str
    required_fields: List[str]
    deadline: str


@dataclass
class AttestationResponse:
    challenge_id: str
    responded_at: str
    identity_signature: Optional[str] = None
    code_shape_hash: Optional[str] = None
    capabilities: Optional[List[str]] = None
    uptime_seconds: Optional[int] = None
    version: Optional[str] = None

    def to_dict(self) -> Dict[str, Any]:
        d: Dict[str, Any] = {
            "challenge_id": self.challenge_id,
            "responded_at": self.responded_at,
        }
        if self.identity_signature is not None:
            d["identity_signature"] = self.identity_signature
        if self.code_shape_hash is not None:
            d["code_shape_hash"] = self.code_shape_hash
        if self.capabilities is not None:
            d["capabilities"] = self.capabilities
        if self.uptime_seconds is not None:
            d["uptime_seconds"] = self.uptime_seconds
        if self.version is not None:
            d["version"] = self.version
        return d


def sign_nonce(nonce_bytes: bytes, signing_key: bytes) -> str:
    h = hashlib.sha256(nonce_bytes + signing_key).digest()
    import base64
    return base64.urlsafe_b64encode(h).rstrip(b"=").decode()


def create_attestation_handler(config: AttestationConfig):
    def handle(challenge: AttestationChallenge) -> AttestationResponse:
        nonce_bytes = bytes.fromhex(challenge.nonce)
        now = datetime.now(timezone.utc).isoformat()

        resp = AttestationResponse(
            challenge_id=challenge.challenge_id,
            responded_at=now,
        )

        for field_name in challenge.required_fields:
            if field_name == "IdentitySignature":
                resp.identity_signature = sign_nonce(nonce_bytes, config.signing_key)
            elif field_name == "CodeShapeHash":
                resp.code_shape_hash = config.code_shape_hash
            elif field_name == "CapabilityList":
                resp.capabilities = config.capabilities
            elif field_name == "UptimeSeconds":
                elapsed = (datetime.now(timezone.utc) - config.uptime_started_at).total_seconds()
                resp.uptime_seconds = int(elapsed)
            elif field_name == "VersionString":
                resp.version = config.version

        return resp

    return handle


def compute_code_shape_hash(files: List[str]) -> str:
    h = hashlib.sha256()
    for f in sorted(files):
        h.update(f.encode())
    return h.hexdigest()
