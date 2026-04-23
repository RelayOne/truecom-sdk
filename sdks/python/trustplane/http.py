"""HTTP client wrapper with connection pooling, retry, circuit breaker, and DPoP."""

from __future__ import annotations

import asyncio
import logging
import time
from typing import Any, Optional

import httpx

from cryptography.hazmat.primitives.asymmetric import ec

from trustplane.dpop import create_dpop_proof
from trustplane.errors import (
    NetworkError,
    RateLimitError,
    error_from_response,
)

_logger = logging.getLogger(__name__)

_SDK_VERSION = "0.1.0"
_DEFAULT_TIMEOUT = 30.0
_MAX_RETRIES = 3
_RETRY_BACKOFF_BASE = 0.5  # seconds
_RETRYABLE_STATUS = {429, 503}

# Circuit breaker settings
_CB_FAILURE_THRESHOLD = 5
_CB_RESET_TIMEOUT = 30.0  # seconds


def _parse_retry_after(value: str, default: float) -> float:
    """Parse a Retry-After header value as seconds; return default if malformed."""
    try:
        parsed = float(value)
        if parsed >= 0:
            return parsed
        _logger.warning("Retry-After header has negative value %r; using default backoff", value)
        return default
    except (TypeError, ValueError):
        _logger.warning("Retry-After header is not a valid number: %r; using default backoff", value)
        return default


class CircuitBreaker:
    """Simple consecutive-failure circuit breaker."""

    def __init__(
        self,
        failure_threshold: int = _CB_FAILURE_THRESHOLD,
        reset_timeout: float = _CB_RESET_TIMEOUT,
    ) -> None:
        self.failure_threshold = failure_threshold
        self.reset_timeout = reset_timeout
        self._consecutive_failures = 0
        self._opened_at: float | None = None

    @property
    def is_open(self) -> bool:
        if self._opened_at is None:
            return False
        if time.monotonic() - self._opened_at >= self.reset_timeout:
            # Half-open: allow one request through
            return False
        return True

    def record_success(self) -> None:
        self._consecutive_failures = 0
        self._opened_at = None

    def record_failure(self) -> None:
        self._consecutive_failures += 1
        if self._consecutive_failures >= self.failure_threshold:
            self._opened_at = time.monotonic()

    def raise_if_open(self) -> None:
        if self.is_open:
            raise NetworkError("Circuit breaker is open — too many consecutive failures")


class HttpClient:
    """Async HTTP client wrapping httpx with retry, circuit breaker, and DPoP."""

    def __init__(
        self,
        base_url: str,
        api_key: str,
        dpop_key: "ec.EllipticCurvePrivateKey",
        timeout: float = _DEFAULT_TIMEOUT,
        max_retries: int = _MAX_RETRIES,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key
        self.dpop_key = dpop_key
        self.max_retries = max_retries
        self._circuit = CircuitBreaker()
        self._access_token: Optional[str] = None
        self._token_expiry: float = 0.0
        self._token_lock = asyncio.Lock()
        self._client = httpx.AsyncClient(
            base_url=self.base_url,
            timeout=httpx.Timeout(timeout),
            headers={
                "User-Agent": f"trustplane-python/{_SDK_VERSION}",
                "Accept": "application/json",
            },
        )

    # -- lifecycle -----------------------------------------------------------

    async def close(self) -> None:
        await self._client.aclose()

    # -- token management ----------------------------------------------------

    async def _ensure_access_token(self) -> str:
        """Return a cached access token, refreshing via exchange if necessary."""
        async with self._token_lock:
            if self._access_token and time.time() < self._token_expiry:
                return self._access_token
            return await self._do_exchange()

    async def _do_exchange(self) -> str:
        """Exchange the API key for a DPoP-bound access token."""
        exchange_url = f"{self.base_url}/v1/auth/apikey-exchange"
        dpop_proof = create_dpop_proof(
            self.dpop_key,
            "POST",
            exchange_url,
            access_token=self.api_key,
        )
        response = await self._client.post(
            "/v1/auth/apikey-exchange",
            json={"api_key": self.api_key},
            headers={"DPoP": dpop_proof},
        )
        if response.status_code != 200:
            body = response.json() if "json" in response.headers.get("content-type", "") else response.text
            raise error_from_response(response.status_code, body)
        data = response.json()
        token: str = data["access_token"]
        expires_in: float = float(data.get("expires_in", 3600))
        self._access_token = token
        self._token_expiry = time.time() + expires_in - 30
        return token

    # -- public request method -----------------------------------------------

    async def request(
        self,
        method: str,
        path: str,
        *,
        json: Any | None = None,
        params: dict[str, Any] | None = None,
        headers: dict[str, str] | None = None,
    ) -> Any:
        """Execute an HTTP request with retry + circuit breaker.

        Returns the parsed JSON body on 2xx (except 202 approval_required).
        Raises the appropriate TrustplaneError otherwise.
        """
        self._circuit.raise_if_open()

        url = f"{self.base_url}{path}"
        last_exc: Exception | None = None

        for attempt in range(self.max_retries + 1):
            token = await self._ensure_access_token()

            dpop_proof = create_dpop_proof(
                self.dpop_key,
                method.upper(),
                url,
                access_token=token,
            )

            merged_headers = {
                "Authorization": f"DPoP {token}",
                "DPoP": dpop_proof,
            }
            if headers:
                merged_headers.update(headers)

            try:
                response = await self._client.request(
                    method.upper(),
                    path,
                    json=json,
                    params=params,
                    headers=merged_headers,
                )
            except (httpx.ConnectError, httpx.TimeoutException, httpx.NetworkError) as exc:
                self._circuit.record_failure()
                last_exc = NetworkError(str(exc), cause=exc)
                if attempt < self.max_retries:
                    await asyncio.sleep(_RETRY_BACKOFF_BASE * (2**attempt))
                    continue
                raise last_exc from exc

            status = response.status_code

            # Parse body — attempt JSON, fall back to raw text for non-JSON responses
            content_type = response.headers.get("content-type", "")
            if "json" in content_type:
                body: Any = response.json()
            else:
                body = response.text

            # On 401, invalidate cached token and retry once
            if status == 401 and attempt == 0:
                self._access_token = None
                self._circuit.record_failure()
                continue

            # Success
            if 200 <= status < 300:
                # Check for approval_required on 202
                if status == 202 and isinstance(body, dict) and body.get("type") == "approval_required":
                    self._circuit.record_success()
                    raise error_from_response(status, body)
                self._circuit.record_success()
                return body

            # Retryable
            if status in _RETRYABLE_STATUS and attempt < self.max_retries:
                self._circuit.record_failure()
                retry_after = _RETRY_BACKOFF_BASE * (2**attempt)
                if status == 429:
                    # Prefer server-provided Retry-After; fall back to computed backoff if malformed
                    ra = response.headers.get("Retry-After")
                    if ra is not None:
                        retry_after = _parse_retry_after(ra, retry_after)
                await asyncio.sleep(retry_after)
                continue

            # Non-retryable error
            self._circuit.record_failure()
            raise error_from_response(status, body)

        # Exhausted retries
        if last_exc:
            raise last_exc
        raise NetworkError("Request failed after retries")
