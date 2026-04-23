"""Tests for the audit sub-client including chain and Merkle proof verification."""

from __future__ import annotations

import hashlib
from datetime import datetime, timezone

import pytest

from trustplane.audit import AuditClient
from trustplane.schemas import AuditEntry


# ---------------------------------------------------------------------------
# query()
# ---------------------------------------------------------------------------

class TestQuery:
    @pytest.mark.asyncio
    async def test_query_returns_paginated_list(self, mock_client, sample_audit_entry):
        mock_client._http.request.return_value = {
            "items": [sample_audit_entry],
            "total": 1,
            "page": 1,
            "page_size": 20,
            "has_more": False,
        }

        result = await mock_client.audit.query(actor_did="did:web:alice.example")
        assert len(result.items) == 1
        assert result.items[0].entry_id == "audit-001"
        assert result.total == 1

    @pytest.mark.asyncio
    async def test_query_passes_filters(self, mock_client, sample_audit_entry):
        mock_client._http.request.return_value = {
            "items": [],
            "total": 0,
            "page": 1,
            "page_size": 20,
            "has_more": False,
        }
        await mock_client.audit.query(
            actor_did="did:web:alice.example",
            action="payment.created",
            resource="pi-001",
        )

        call_kwargs = mock_client._http.request.call_args
        params = call_kwargs.kwargs.get("params", {})
        assert params["actor_did"] == "did:web:alice.example"
        assert params["action"] == "payment.created"
        assert params["resource"] == "pi-001"


# ---------------------------------------------------------------------------
# verify_chain()
# ---------------------------------------------------------------------------

def _make_chain(n: int) -> list[AuditEntry]:
    """Build a valid hash-linked chain of n entries."""
    entries = []
    prev_hash = "0" * 64
    for i in range(n):
        entry_id = f"entry-{i}"
        action = "test.action"
        actor_did = "did:web:actor.example"
        ts = datetime(2025, 1, 1, 0, 0, i, tzinfo=timezone.utc)

        preimage = f"{prev_hash}|{entry_id}|{action}|{actor_did}|{ts.isoformat()}".encode()
        entry_hash = hashlib.sha256(preimage).hexdigest()

        entries.append(
            AuditEntry(
                entry_id=entry_id,
                sequence=i,
                timestamp=ts,
                actor_did=actor_did,
                action=action,
                resource="res",
                hash=entry_hash,
                previous_hash=prev_hash,
                signature="",
            )
        )
        prev_hash = entry_hash
    return entries


class TestVerifyChain:
    def test_valid_chain(self, mock_client):
        chain = _make_chain(5)
        assert mock_client.audit.verify_chain(chain) is True

    def test_empty_chain(self, mock_client):
        assert mock_client.audit.verify_chain([]) is True

    def test_single_entry_chain(self, mock_client):
        chain = _make_chain(1)
        assert mock_client.audit.verify_chain(chain) is True

    def test_tampered_hash_detected(self, mock_client):
        chain = _make_chain(3)
        # Corrupt the hash of the middle entry
        chain[1].hash = "deadbeef" * 8
        with pytest.raises(ValueError, match="Hash mismatch"):
            mock_client.audit.verify_chain(chain)

    def test_broken_linkage_detected(self, mock_client):
        chain = _make_chain(3)
        # Break the linkage: make entry[2].previous_hash wrong
        chain[2].previous_hash = "badc0ffee" + "0" * 55
        # This should detect chain break (the hash itself will also mismatch
        # because previous_hash is part of the preimage)
        with pytest.raises(ValueError):
            mock_client.audit.verify_chain(chain)


# ---------------------------------------------------------------------------
# verify_proof() — Merkle inclusion proof
# ---------------------------------------------------------------------------

class TestVerifyProof:
    def _sha256(self, data: bytes) -> bytes:
        return hashlib.sha256(data).digest()

    def test_valid_merkle_proof(self, mock_client):
        # Build a tiny Merkle tree:  root = H(H(A) + H(B))
        leaf_a = self._sha256(b"entry-a")
        leaf_b = self._sha256(b"entry-b")
        root = self._sha256(leaf_a + leaf_b)

        proof = [{"hash": leaf_b.hex(), "side": "right"}]
        assert mock_client.audit.verify_proof(
            leaf_hash=leaf_a.hex(),
            proof=proof,
            root_hash=root.hex(),
        ) is True

    def test_invalid_merkle_proof(self, mock_client):
        leaf_a = self._sha256(b"entry-a")
        wrong_root = "f" * 64
        proof = [{"hash": self._sha256(b"entry-b").hex(), "side": "right"}]

        with pytest.raises(ValueError, match="Merkle proof invalid"):
            mock_client.audit.verify_proof(
                leaf_hash=leaf_a.hex(),
                proof=proof,
                root_hash=wrong_root,
            )

    def test_deeper_merkle_proof(self, mock_client):
        # 4-leaf tree: root = H( H(H(A)+H(B)) + H(H(C)+H(D)) )
        a, b, c, d = [self._sha256(f"leaf-{i}".encode()) for i in range(4)]
        hab = self._sha256(a + b)
        hcd = self._sha256(c + d)
        root = self._sha256(hab + hcd)

        # Prove leaf A: sibling B (right), then sibling H(C,D) (right)
        proof = [
            {"hash": b.hex(), "side": "right"},
            {"hash": hcd.hex(), "side": "right"},
        ]
        assert mock_client.audit.verify_proof(
            leaf_hash=a.hex(),
            proof=proof,
            root_hash=root.hex(),
        ) is True

        # Prove leaf D: sibling C (left), then sibling H(A,B) (left)
        proof_d = [
            {"hash": c.hex(), "side": "left"},
            {"hash": hab.hex(), "side": "left"},
        ]
        assert mock_client.audit.verify_proof(
            leaf_hash=d.hex(),
            proof=proof_d,
            root_hash=root.hex(),
        ) is True
