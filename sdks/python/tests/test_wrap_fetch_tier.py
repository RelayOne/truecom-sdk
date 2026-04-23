"""Tests for wrap(), fetch(), and with_tier() in PrimitivesClient (Task 8 + Task 9)."""

from __future__ import annotations

from unittest.mock import AsyncMock

import pytest

from trustplane.primitives import (
    Money,
    PrimitivesClient,
    TIER_ARBITRATION,
    TIER_CHALLENGED,
    TIER_OPTIMISTIC,
    with_tier,
    WrapResult,
)


# ---------------------------------------------------------------------------
# Shared helpers
# ---------------------------------------------------------------------------

def _make_client() -> PrimitivesClient:
    """Return a PrimitivesClient backed by a mocked HttpClient."""
    mock_http = AsyncMock()
    return PrimitivesClient(mock_http)


_WRAP_RESPONSE = {
    "wrap_id": "wrap-uuid-001",
    "status": "captured",
    "rail": "x402",
    "reputation_recorded": True,
}

_FETCH_RESPONSE = {
    "fetch_id": "fetch-uuid-001",
    "status": "paid",
}

_VERIFY_RESPONSE = {
    "contract_id": "ctr-001",
    "tier": "optimistic",
    "passed": True,
    "checks": [{"name": "output_hash", "passed": True}],
}


# ---------------------------------------------------------------------------
# wrap() tests
# ---------------------------------------------------------------------------

class TestWrap:
    @pytest.mark.asyncio
    async def test_posts_to_v1_wrap_and_returns_wrap_result(self):
        """wrap() must POST to /v1/wrap and return a WrapResult."""
        client = _make_client()
        client._http.request.return_value = _WRAP_RESPONSE

        result = await client.wrap(
            rail="x402",
            endpoint="https://vendor.example.com/api",
            payment=Money(amount="1.50", currency="USD"),
            method="POST",
        )

        assert isinstance(result, WrapResult)
        assert result.wrap_id == "wrap-uuid-001"
        assert result.status == "captured"
        assert result.rail == "x402"
        assert result.reputation_recorded is True

        client._http.request.assert_called_once()
        call_kwargs = client._http.request.call_args
        assert call_kwargs[0][0] == "POST"
        assert call_kwargs[0][1] == "/v1/wrap"
        body = call_kwargs[1]["json"]
        assert body["amount_cents"] == 150
        assert body["rail"] == "x402"

    @pytest.mark.asyncio
    async def test_reputation_recorded_false_maps_correctly(self):
        """reputation_recorded=False is not coerced to True."""
        client = _make_client()
        client._http.request.return_value = {**_WRAP_RESPONSE, "reputation_recorded": False}

        result = await client.wrap(
            rail="stripe",
            endpoint="https://vendor.example.com/api",
            payment=Money(amount="5.00", currency="USD"),
        )

        assert result.reputation_recorded is False

    @pytest.mark.asyncio
    async def test_optional_body_and_headers_included(self):
        """Optional body and headers are forwarded in the request payload."""
        client = _make_client()
        client._http.request.return_value = _WRAP_RESPONSE

        await client.wrap(
            rail="stripe",
            endpoint="https://vendor.example.com/api",
            payment=Money(amount="5.00", currency="USD"),
            body={"items": [{"id": 1}]},
            headers={"X-Custom": "value"},
        )

        body = client._http.request.call_args[1]["json"]
        assert body["body"] == {"items": [{"id": 1}]}
        assert body["headers"] == {"X-Custom": "value"}


# ---------------------------------------------------------------------------
# fetch() tests
# ---------------------------------------------------------------------------

class TestFetch:
    @pytest.mark.asyncio
    async def test_posts_to_v1_fetch_and_returns_dict(self):
        """fetch() must POST to /v1/fetch and return fetch_id + status."""
        client = _make_client()
        client._http.request.return_value = _FETCH_RESPONSE

        result = await client.fetch("https://paywalled.example.com/data")

        assert result["fetch_id"] == "fetch-uuid-001"
        assert result["status"] == "paid"

        client._http.request.assert_called_once()
        call_kwargs = client._http.request.call_args
        assert call_kwargs[0][0] == "POST"
        assert call_kwargs[0][1] == "/v1/fetch"
        body = call_kwargs[1]["json"]
        assert body["url"] == "https://paywalled.example.com/data"

    @pytest.mark.asyncio
    async def test_includes_max_payment_cents_when_provided(self):
        """max_payment_cents is included in the request body when provided."""
        client = _make_client()
        client._http.request.return_value = _FETCH_RESPONSE

        await client.fetch("https://paywalled.example.com/data", max_payment_cents=500)

        body = client._http.request.call_args[1]["json"]
        assert body["max_payment_cents"] == 500

    @pytest.mark.asyncio
    async def test_omits_max_payment_cents_when_not_provided(self):
        """max_payment_cents is omitted from the request body when not provided."""
        client = _make_client()
        client._http.request.return_value = _FETCH_RESPONSE

        await client.fetch("https://paywalled.example.com/data")

        body = client._http.request.call_args[1]["json"]
        assert "max_payment_cents" not in body


# ---------------------------------------------------------------------------
# with_tier() + verify_output() tests
# ---------------------------------------------------------------------------

class TestWithTier:
    def test_tier_constants_exported(self):
        """TIER_* constants match the gateway enum values."""
        assert TIER_OPTIMISTIC == "optimistic"
        assert TIER_CHALLENGED == "challenged"
        assert TIER_ARBITRATION == "arbitration"

    @pytest.mark.asyncio
    async def test_with_tier_passes_tier_to_verify_output(self):
        """with_tier(TIER_CHALLENGED) causes verify_output to send tier=challenged."""
        client = _make_client()
        client._http.request.return_value = {**_VERIFY_RESPONSE, "tier": "challenged"}

        await client.verify_output("ctr-001", {"result": "ok"}, with_tier(TIER_CHALLENGED))

        body = client._http.request.call_args[1]["json"]
        assert body["tier"] == "challenged"

    @pytest.mark.asyncio
    async def test_defaults_to_optimistic_when_no_option_provided(self):
        """verify_output defaults to TIER_OPTIMISTIC when no with_tier option is passed."""
        client = _make_client()
        client._http.request.return_value = _VERIFY_RESPONSE

        await client.verify_output("ctr-001", {"result": "ok"})

        body = client._http.request.call_args[1]["json"]
        assert body["tier"] == "optimistic"

    @pytest.mark.asyncio
    async def test_invalid_tier_raises_value_error_before_http(self):
        """An invalid tier string raises ValueError without making any HTTP call."""
        client = _make_client()

        with pytest.raises(ValueError, match='invalid verification tier: "bogus-tier"'):
            await client.verify_output("ctr-001", {"result": "ok"}, with_tier("bogus-tier"))

        client._http.request.assert_not_called()

    @pytest.mark.asyncio
    async def test_last_with_tier_wins(self):
        """When multiple with_tier options are passed, the last one wins."""
        client = _make_client()
        client._http.request.return_value = {**_VERIFY_RESPONSE, "tier": "arbitration"}

        await client.verify_output(
            "ctr-001",
            {"result": "ok"},
            with_tier(TIER_CHALLENGED),
            with_tier(TIER_ARBITRATION),
        )

        body = client._http.request.call_args[1]["json"]
        assert body["tier"] == "arbitration"
