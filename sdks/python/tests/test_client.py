"""Tests for TrustplaneClient construction, validation, context manager, and circuit breaker."""

from __future__ import annotations

import asyncio
import time
from unittest.mock import AsyncMock, patch

import pytest

from trustplane.client import TrustplaneClient
from trustplane.errors import NetworkError, ValidationError
from trustplane.http import CircuitBreaker


# ---------------------------------------------------------------------------
# Construction & validation
# ---------------------------------------------------------------------------

class TestClientConstruction:
    def test_valid_live_key(self):
        client = TrustplaneClient(api_key="tp_abcdefghijklmnop", org_id="org-1")
        assert client.api_key == "tp_abcdefghijklmnop"
        assert client.org_id == "org-1"

    def test_valid_test_key(self):
        client = TrustplaneClient(api_key="tp_test_abcdefghijklmnop", org_id="org-1")
        assert client.api_key.startswith("tp_test_")

    def test_invalid_key_prefix(self):
        with pytest.raises(ValidationError, match="api_key"):
            TrustplaneClient(api_key="sk_bad_key_here_1234", org_id="org-1")

    def test_key_too_short(self):
        with pytest.raises(ValidationError, match="api_key"):
            TrustplaneClient(api_key="tp_short", org_id="org-1")

    def test_empty_key(self):
        with pytest.raises(ValidationError):
            TrustplaneClient(api_key="", org_id="org-1")

    def test_empty_org_id(self):
        with pytest.raises(ValidationError, match="org_id"):
            TrustplaneClient(api_key="tp_test_abcdefghijklmnop", org_id="")

    def test_whitespace_org_id(self):
        with pytest.raises(ValidationError, match="org_id"):
            TrustplaneClient(api_key="tp_test_abcdefghijklmnop", org_id="   ")

    def test_sub_clients_are_lazy(self):
        client = TrustplaneClient(api_key="tp_test_abcdefghijklmnop", org_id="org-1")
        assert client._pay is None
        assert client._identity is None
        # Accessing the property should instantiate
        _ = client.pay
        assert client._pay is not None

    def test_sub_clients_share_http(self):
        client = TrustplaneClient(api_key="tp_test_abcdefghijklmnop", org_id="org-1")
        pay_http = client.pay._http
        identity_http = client.identity._http
        assert pay_http is identity_http


# ---------------------------------------------------------------------------
# Async context manager
# ---------------------------------------------------------------------------

class TestContextManager:
    @pytest.mark.asyncio
    async def test_context_manager_closes(self):
        client = TrustplaneClient(api_key="tp_test_abcdefghijklmnop", org_id="org-1")
        client._http.close = AsyncMock()
        async with client:
            pass
        client._http.close.assert_awaited_once()

    @pytest.mark.asyncio
    async def test_context_manager_closes_on_exception(self):
        client = TrustplaneClient(api_key="tp_test_abcdefghijklmnop", org_id="org-1")
        client._http.close = AsyncMock()
        with pytest.raises(RuntimeError):
            async with client:
                raise RuntimeError("boom")
        client._http.close.assert_awaited_once()


# ---------------------------------------------------------------------------
# Circuit breaker
# ---------------------------------------------------------------------------

class TestCircuitBreaker:
    def test_starts_closed(self):
        cb = CircuitBreaker(failure_threshold=3, reset_timeout=10.0)
        assert not cb.is_open

    def test_opens_after_threshold(self):
        cb = CircuitBreaker(failure_threshold=3, reset_timeout=10.0)
        for _ in range(3):
            cb.record_failure()
        assert cb.is_open

    def test_does_not_open_below_threshold(self):
        cb = CircuitBreaker(failure_threshold=3, reset_timeout=10.0)
        cb.record_failure()
        cb.record_failure()
        assert not cb.is_open

    def test_success_resets_count(self):
        cb = CircuitBreaker(failure_threshold=3, reset_timeout=10.0)
        cb.record_failure()
        cb.record_failure()
        cb.record_success()
        cb.record_failure()
        cb.record_failure()
        assert not cb.is_open

    def test_resets_after_timeout(self):
        cb = CircuitBreaker(failure_threshold=2, reset_timeout=0.1)
        cb.record_failure()
        cb.record_failure()
        assert cb.is_open
        time.sleep(0.15)
        assert not cb.is_open  # half-open

    def test_raise_if_open(self):
        cb = CircuitBreaker(failure_threshold=1, reset_timeout=60.0)
        cb.record_failure()
        with pytest.raises(NetworkError, match="Circuit breaker"):
            cb.raise_if_open()
