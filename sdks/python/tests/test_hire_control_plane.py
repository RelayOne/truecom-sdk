"""Tests for hire() control plane routing logic (TASK-9)."""

from __future__ import annotations

import base64
import hashlib
import json
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from trustplane.primitives import ControlPlane, HireResult, Money, PrimitivesClient


# ---------------------------------------------------------------------------
# Shared fixture helpers
# ---------------------------------------------------------------------------

def _make_client() -> PrimitivesClient:
    """Return a PrimitivesClient with a mocked HttpClient."""
    mock_http = AsyncMock()
    return PrimitivesClient(mock_http)


_HIRE_RESPONSE = {
    "contract_id": "ctr-001",
    "escrow_id": "esc-001",
    "fee_estimate_cents": 50,
    "route_complexity": "simple",
    "status": "active",
}

_PROVIDER_DID = "did:web:provider.example"
_CP_URL = "https://cp.provider.example"
_MAX_COST = Money(amount="10.00", currency="USD")


# ---------------------------------------------------------------------------
# Tests — routing
# ---------------------------------------------------------------------------

class TestHireControlPlaneRouting:
    @pytest.mark.asyncio
    async def test_required_enforcement_routes_via_control_plane(self):
        """When enforcement=required, hire must go to the control plane, not /v1/hire."""
        client = _make_client()
        registry_entry = {
            "did": _PROVIDER_DID,
            "control_plane": {
                "enforcement": "required",
                "url": _CP_URL,
                "type": "router-core",
                "healthy": True,
            },
        }

        with patch.object(client, "_get_registry_entry", new=AsyncMock(return_value=registry_entry)), \
             patch.object(client, "_post_to_control_plane", new=AsyncMock(return_value=_HIRE_RESPONSE)) as mock_cp:

            result = await client.hire(
                _PROVIDER_DID,
                {"description": "test task"},
                max_cost=_MAX_COST,
            )

        mock_cp.assert_called_once()
        assert mock_cp.call_args[0][0] == _CP_URL
        client._http.request.assert_not_called()
        assert isinstance(result, HireResult)
        assert result.contract_id == "ctr-001"
        assert result.status == "active"

    @pytest.mark.asyncio
    async def test_preferred_enforcement_falls_back_on_error(self):
        """When enforcement=preferred and the control plane raises, hire succeeds via /v1/hire."""
        client = _make_client()
        registry_entry = {
            "did": _PROVIDER_DID,
            "control_plane": {
                "enforcement": "preferred",
                "url": _CP_URL,
                "type": "router-core",
                "healthy": True,
            },
        }
        client._http.request.return_value = _HIRE_RESPONSE

        with patch.object(client, "_get_registry_entry", new=AsyncMock(return_value=registry_entry)), \
             patch.object(client, "_post_to_control_plane", new=AsyncMock(side_effect=Exception("cp timeout"))):

            result = await client.hire(
                _PROVIDER_DID,
                {"description": "test task"},
                max_cost=_MAX_COST,
            )

        client._http.request.assert_called_once()
        call_args = client._http.request.call_args
        assert call_args[0] == ("POST", "/v1/hire")
        assert isinstance(result, HireResult)
        assert result.contract_id == "ctr-001"

    @pytest.mark.asyncio
    async def test_no_control_plane_uses_direct_hire(self):
        """When _get_registry_entry returns None, hire goes directly to /v1/hire."""
        client = _make_client()
        client._http.request.return_value = _HIRE_RESPONSE

        with patch.object(client, "_get_registry_entry", new=AsyncMock(return_value=None)):
            result = await client.hire(
                _PROVIDER_DID,
                {"description": "test task"},
                max_cost=_MAX_COST,
            )

        client._http.request.assert_called_once()
        call_args = client._http.request.call_args
        assert call_args[0] == ("POST", "/v1/hire")
        assert isinstance(result, HireResult)
        assert result.contract_id == "ctr-001"


# ---------------------------------------------------------------------------
# Tests — Ed25519 signing
# ---------------------------------------------------------------------------

class TestHireEd25519Signing:
    @pytest.mark.asyncio
    async def test_signing_key_attaches_signature_header(self):
        """When a signing_key is provided, _post_to_control_plane sets X-TrustPlane-Signature."""
        private_key = Ed25519PrivateKey.generate()
        public_key = private_key.public_key()

        mock_http = AsyncMock()
        client = PrimitivesClient(mock_http, signing_key=private_key)

        captured: dict = {}

        async def fake_post(url: str, content: bytes, headers: dict, **kwargs):
            captured["headers"] = dict(headers)
            captured["content"] = content
            mock_resp = MagicMock()
            mock_resp.raise_for_status = MagicMock()
            mock_resp.json.return_value = _HIRE_RESPONSE
            return mock_resp

        import httpx

        with patch.object(httpx.AsyncClient, "post", new=AsyncMock(side_effect=fake_post)):
            await client._post_to_control_plane(_CP_URL, {"task": "test"})

        headers = captured["headers"]
        assert "X-TrustPlane-Signature" in headers
        assert "X-TrustPlane-Timestamp" in headers

        ts = headers["X-TrustPlane-Timestamp"]
        body_bytes = json.dumps({"task": "test"}, separators=(",", ":")).encode()
        body_hash = hashlib.sha256(body_bytes).hexdigest()
        signing_input = f"POST./v1/hire.{ts}.{body_hash}".encode()

        sig_bytes = base64.b64decode(headers["X-TrustPlane-Signature"])
        # Ed25519 verify raises InvalidSignature if invalid — no exception means valid
        public_key.verify(sig_bytes, signing_input)

    @pytest.mark.asyncio
    async def test_no_signing_key_omits_signature_header(self):
        """When no signing_key is provided, X-TrustPlane-Signature is absent."""
        mock_http = AsyncMock()
        client = PrimitivesClient(mock_http)

        captured: dict = {}

        async def fake_post(url: str, content: bytes, headers: dict, **kwargs):
            captured["headers"] = dict(headers)
            mock_resp = MagicMock()
            mock_resp.raise_for_status = MagicMock()
            mock_resp.json.return_value = _HIRE_RESPONSE
            return mock_resp

        import httpx

        with patch.object(httpx.AsyncClient, "post", new=AsyncMock(side_effect=fake_post)):
            await client._post_to_control_plane(_CP_URL, {"task": "test"})

        assert "X-TrustPlane-Signature" not in captured["headers"]
        assert "X-TrustPlane-Timestamp" in captured["headers"]
