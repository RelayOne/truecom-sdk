"""Shared pytest fixtures for TrustPlane SDK tests."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from trustplane.client import TrustplaneClient
from trustplane.dpop import generate_keypair
from trustplane.http import HttpClient
from trustplane.schemas import AgentIdentity, AuditEntry, PaymentIntent, PaymentStatus


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

class MockHttpClient:
    """A thin wrapper that records calls and returns canned responses."""

    def __init__(self) -> None:
        self.request = AsyncMock()
        self.close = AsyncMock()
        self.calls: list[tuple[str, str, dict[str, Any]]] = []
        self._circuit = MagicMock()
        self._circuit.is_open = False

    def set_response(self, data: Any) -> None:
        self.request.return_value = data


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------

@pytest.fixture
def mock_http() -> MockHttpClient:
    return MockHttpClient()


@pytest.fixture
def mock_client(mock_http: MockHttpClient) -> TrustplaneClient:
    """Return a TrustplaneClient whose internal HTTP layer is mocked out."""
    client = TrustplaneClient.__new__(TrustplaneClient)
    client.api_key = "tp_test_abcdefghijklmnop"
    client.org_id = "org-test-1"
    client.base_url = "https://api.trustplane.com"
    client._dpop_key = generate_keypair()
    client._http = mock_http  # type: ignore[assignment]
    client._identity = None
    client._pay = None
    client._audit = None
    client._registry = None
    client._reputation = None
    client._delegation = None
    return client


@pytest.fixture
def sample_identity() -> dict[str, Any]:
    return {
        "agent_id": "agent-001",
        "did": "did:web:alice.example",
        "org_id": "org-test-1",
        "name": "Alice Agent",
        "public_key_jwk": {"kty": "OKP", "crv": "Ed25519", "x": "abc123"},
        "capabilities": ["payments", "audit"],
        "status": "active",
        "created_at": "2025-01-01T00:00:00Z",
        "updated_at": "2025-01-01T00:00:00Z",
    }


@pytest.fixture
def sample_payment_intent() -> dict[str, Any]:
    return {
        "intent_id": "pi-001",
        "from_did": "did:web:alice.example",
        "to_did": "did:web:bob.example",
        "amount": "25.00",
        "currency": "USD",
        "description": "Test payment",
        "metadata": {},
        "status": "pending",
        "created_at": "2025-01-01T00:00:00Z",
        "updated_at": "2025-01-01T00:00:00Z",
    }


@pytest.fixture
def sample_audit_entry() -> dict[str, Any]:
    return {
        "entry_id": "audit-001",
        "sequence": 1,
        "timestamp": "2025-01-01T00:00:00Z",
        "actor_did": "did:web:alice.example",
        "action": "payment.created",
        "resource": "pi-001",
        "details": {"amount": "25.00"},
        "hash": "abcdef1234567890",
        "previous_hash": "0000000000000000",
        "signature": "",
    }
