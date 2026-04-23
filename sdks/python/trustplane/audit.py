"""Audit trail sub-client with hash-chain and Merkle proof verification."""

from __future__ import annotations

import base64
import hashlib
from typing import TYPE_CHECKING, Any

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

from trustplane.schemas import AuditEntry, PaginatedList

if TYPE_CHECKING:
    from trustplane.http import HttpClient


def _b64url_decode(s: str) -> bytes:
    padding = 4 - len(s) % 4
    if padding != 4:
        s += "=" * padding
    return base64.urlsafe_b64decode(s)


class AuditClient:
    """Query and verify the immutable audit log."""

    def __init__(self, http: HttpClient) -> None:
        self._http = http

    async def query(
        self,
        actor_did: str | None = None,
        action: str | None = None,
        resource: str | None = None,
        start_time: str | None = None,
        end_time: str | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> PaginatedList[AuditEntry]:
        """Query audit log entries with filters."""
        params: dict[str, Any] = {"page": page, "page_size": page_size}
        if actor_did:
            params["actor_did"] = actor_did
        if action:
            params["action"] = action
        if resource:
            params["resource"] = resource
        if start_time:
            params["start_time"] = start_time
        if end_time:
            params["end_time"] = end_time

        data = await self._http.request("GET", "/v1/audit/entries", params=params)
        items = [AuditEntry.model_validate(i) for i in data.get("items", [])]
        return PaginatedList[AuditEntry](
            items=items,
            total=data.get("total", len(items)),
            page=data.get("page", page),
            page_size=data.get("page_size", page_size),
            has_more=data.get("has_more", False),
        )

    async def get_entry(self, entry_id: str) -> AuditEntry:
        """Retrieve a single audit entry."""
        data = await self._http.request("GET", f"/v1/audit/entries/{entry_id}")
        return AuditEntry.model_validate(data)

    def verify_chain(
        self,
        entries: list[AuditEntry],
        public_key_bytes: bytes | None = None,
    ) -> bool:
        """Verify hash linkage (and optionally Ed25519 signatures) of a chain of entries.

        Entries must be sorted by sequence in ascending order.
        Returns True if the entire chain is valid.
        Raises ValueError on any verification failure.
        """
        if not entries:
            return True

        pub_key: Ed25519PublicKey | None = None
        if public_key_bytes is not None:
            pub_key = Ed25519PublicKey.from_public_bytes(public_key_bytes)

        for i, entry in enumerate(entries):
            # Compute expected hash: SHA-256(previous_hash || entry_id || action || actor_did || timestamp)
            preimage = (
                f"{entry.previous_hash}|{entry.entry_id}|{entry.action}"
                f"|{entry.actor_did}|{entry.timestamp.isoformat()}"
            ).encode()
            expected_hash = hashlib.sha256(preimage).hexdigest()

            if entry.hash and entry.hash != expected_hash:
                raise ValueError(
                    f"Hash mismatch at sequence {entry.sequence}: "
                    f"expected {expected_hash}, got {entry.hash}"
                )

            # Check linkage: this entry's previous_hash must equal prior entry's hash
            if i > 0:
                prev = entries[i - 1]
                if entry.previous_hash and prev.hash and entry.previous_hash != prev.hash:
                    raise ValueError(
                        f"Chain broken at sequence {entry.sequence}: "
                        f"previous_hash {entry.previous_hash} != prior hash {prev.hash}"
                    )

            # Verify Ed25519 signature if a public key was supplied
            if pub_key and entry.signature:
                sig_bytes = _b64url_decode(entry.signature)
                try:
                    pub_key.verify(sig_bytes, expected_hash.encode())
                except Exception as exc:
                    raise ValueError(
                        f"Signature invalid at sequence {entry.sequence}: {exc}"
                    ) from exc

        return True

    async def get_proof(self, entry_id: str) -> dict[str, Any]:
        """Fetch a Merkle inclusion proof for a given audit entry."""
        data = await self._http.request("GET", f"/v1/audit/entries/{entry_id}/proof")
        return data

    def verify_proof(
        self,
        leaf_hash: str,
        proof: list[dict[str, str]],
        root_hash: str,
    ) -> bool:
        """Verify a Merkle inclusion proof.

        Parameters
        ----------
        leaf_hash:
            Hex-encoded SHA-256 of the leaf (audit entry hash).
        proof:
            List of ``{"hash": "<hex>", "side": "left"|"right"}`` sibling nodes.
        root_hash:
            Expected Merkle root hash.

        Returns True if the proof is valid, raises ValueError otherwise.
        """
        current = bytes.fromhex(leaf_hash)

        for node in proof:
            sibling = bytes.fromhex(node["hash"])
            if node["side"] == "left":
                combined = sibling + current
            else:
                combined = current + sibling
            current = hashlib.sha256(combined).digest()

        computed_root = current.hex()
        if computed_root != root_hash:
            raise ValueError(
                f"Merkle proof invalid: computed root {computed_root} != expected {root_hash}"
            )
        return True

    async def export(
        self,
        start_time: str | None = None,
        end_time: str | None = None,
        format: str = "json",
    ) -> Any:
        """Export audit entries in bulk."""
        params: dict[str, Any] = {"format": format}
        if start_time:
            params["start_time"] = start_time
        if end_time:
            params["end_time"] = end_time
        return await self._http.request("GET", "/v1/audit/export", params=params)
