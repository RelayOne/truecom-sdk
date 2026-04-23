"""Primitive methods for the TrustPlane agent-to-agent workflow.

Provides Find, Hire, VerifyOutput, Settle, Dispute, Wrap, and Fetch
operations as a mixin or standalone client backed by the shared HttpClient.
"""

from __future__ import annotations

import dataclasses
import hashlib
import json
from dataclasses import dataclass, field
from typing import Any, Callable, Dict, List, Optional

from trustplane.errors import TrustplaneError

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

# ---------------------------------------------------------------------------
# Tier constants (mirrors Go SDK TierOptimistic / TierChallenged / TierArbitration)
# ---------------------------------------------------------------------------

TIER_OPTIMISTIC  = "optimistic"
TIER_CHALLENGED  = "challenged"
TIER_ARBITRATION = "arbitration"

_VALID_TIERS = frozenset([TIER_OPTIMISTIC, TIER_CHALLENGED, TIER_ARBITRATION])


@dataclass
class _VerifyConfig:
    tier: str = TIER_OPTIMISTIC
    tier_set: bool = False
    tier_bad_val: str = ""


# VerifyOption is a callable that mutates a _VerifyConfig.
VerifyOption = Callable[[_VerifyConfig], None]


def with_tier(tier: str) -> VerifyOption:
    """Return a VerifyOption that sets the verification tier.

    Valid values are TIER_OPTIMISTIC, TIER_CHALLENGED, and TIER_ARBITRATION.
    Passing an invalid tier causes the subsequent verify_output() call to
    raise ValueError before making any HTTP request.
    """
    def _apply(cfg: _VerifyConfig) -> None:
        cfg.tier_set = True
        if tier not in _VALID_TIERS:
            cfg.tier_bad_val = tier
            return
        cfg.tier = tier

    return _apply


@dataclass
class Money:
    """A monetary amount with currency."""

    amount: str
    currency: str


@dataclass
class Provider:
    """A discovered provider from the registry."""

    did: str
    trust_score: float
    registry_tier: str


@dataclass
class ControlPlane:
    """Router-Core control plane configuration."""

    enforcement: str = "none"  # "none", "preferred", "required"
    url: Optional[str] = None
    type: Optional[str] = None
    healthy: bool = True


@dataclass
class HireResult:
    """Returned after successfully hiring a provider."""

    contract_id: str
    escrow_id: str
    fee_estimate_cents: int
    route_complexity: str
    status: str


@dataclass
class VerificationResult:
    """Returned after verifying contract output."""

    contract_id: str
    tier: str
    passed: bool
    checks: list


@dataclass
class SettleTicket:
    """Returned after initiating settlement for a contract."""

    ticket_id: str
    contract_id: str
    status: str


@dataclass
class DisputeHandle:
    """Returned after filing a dispute."""

    dispute_id: str
    contract_id: str
    code: str
    state: str


@dataclass
class WrapResult:
    """Returned after a wrapped API call."""

    wrap_id: str
    status: str
    rail: str
    reputation_recorded: bool


class PrimitivesClient:
    """Provides primitive agent-to-agent workflow operations.

    Uses the shared ``HttpClient`` for all HTTP communication, inheriting
    retry logic, circuit breaker protection, and DPoP authentication.

    Args:
        http_client: The shared HTTP client for gateway requests.
        signing_key: Optional Ed25519 private key. When provided, every POST to
            a provider's Router-Core control plane includes an
            ``X-TrustPlane-Signature`` header containing
            ``base64(Ed25519Sign(key, "POST./v1/hire.<ts_ms>.<sha256hex(body)>"))``.
    """

    def __init__(
        self,
        http_client: Any,
        signing_key: Optional[Ed25519PrivateKey] = None,
    ) -> None:
        self._http = http_client
        self._signing_key = signing_key

    async def _get_registry_entry(self, provider_did: str) -> Optional[dict]:
        """Fetch registry entry by DID. Returns None on 404 or network failure (fail-open)."""
        try:
            return await self._http.request("GET", f"/v1/registry/did/{provider_did}")
        except TrustplaneError as err:
            if getattr(err, "status_code", None) == 404:
                return None
            # Fail-open: registry unavailable must not block hire.
            return None

    async def _post_to_control_plane(self, cp_url: str, body: dict) -> dict:
        """POST a hire request to a provider's Router-Core control plane.

        Attaches identity headers, including Ed25519 signature when a signing
        key has been configured (resolves BLOCKED(B9-SIG)).
        """
        import base64
        import time

        import httpx

        ts = str(int(time.time() * 1000))
        body_bytes = json.dumps(body, separators=(",", ":")).encode()
        body_hash = hashlib.sha256(body_bytes).hexdigest()

        headers: Dict[str, str] = {
            "Content-Type": "application/json",
            "X-TrustPlane-Timestamp": ts,
        }

        if self._signing_key is not None:
            signing_input = f"POST./v1/hire.{ts}.{body_hash}".encode()
            raw_sig = self._signing_key.sign(signing_input)
            headers["X-TrustPlane-Signature"] = base64.b64encode(raw_sig).decode()

        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.post(
                f"{cp_url.rstrip('/')}/v1/hire",
                content=body_bytes,
                headers=headers,
            )
            resp.raise_for_status()
            return resp.json()

    async def find(
        self,
        capability: str,
        *,
        min_trust: Optional[float] = None,
        max_price_cents: Optional[int] = None,
        require_frameworks: Optional[List[str]] = None,
        sovereignty_required: bool = False,
        tags: Optional[List[str]] = None,
        limit: int = 20,
    ) -> List[Provider]:
        """Discover providers matching the given criteria."""
        body: Dict[str, Any] = {"capability": capability, "limit": limit}
        if min_trust is not None:
            body["min_trust"] = min_trust
        if max_price_cents is not None:
            body["max_price_cents"] = max_price_cents
        if require_frameworks:
            body["require_frameworks"] = require_frameworks
        if sovereignty_required:
            body["sovereignty_required"] = True
        if tags:
            body["tags"] = tags

        data = await self._http.request("POST", "/v1/find", json=body)
        return [Provider(**p) for p in data.get("providers", [])]

    async def hire(
        self,
        provider: str,
        task: Any,
        *,
        max_cost: Money,
        pay_from: str = "balance",
        verification: str = "auto",
        idempotency_key: Optional[str] = None,
    ) -> HireResult:
        """Hire a provider for a task, placing funds in escrow."""
        body: Dict[str, Any] = {
            "provider_did": provider,
            "task": task,
            "max_cost_cents": int(float(max_cost.amount) * 100),
            "currency": max_cost.currency,
            "pay_from": pay_from,
            "verification": verification,
        }
        if idempotency_key:
            body["idempotency_key"] = idempotency_key

        # Check for control plane routing
        entry = await self._get_registry_entry(provider)
        if entry:
            cp_data = entry.get("control_plane")
            if cp_data:
                enforcement = cp_data.get("enforcement", "none")
                cp_url = cp_data.get("url")
                if enforcement == "required" and cp_url:
                    data = await self._post_to_control_plane(cp_url, body)
                    return HireResult(**{k: data[k] for k in HireResult.__dataclass_fields__ if k in data})
                elif enforcement == "preferred" and cp_url:
                    try:
                        data = await self._post_to_control_plane(cp_url, body)
                        return HireResult(**{k: data[k] for k in HireResult.__dataclass_fields__ if k in data})
                    except Exception as _err:  # preferred: fall through to direct hire on failure
                        enforcement = "none"  # reset so we fall through to direct hire below

        # Direct hire via TrustPlane gateway
        data = await self._http.request("POST", "/v1/hire", json=body)
        return HireResult(**{k: data[k] for k in HireResult.__dataclass_fields__ if k in data})

    async def verify_output(
        self,
        contract_id: str,
        output: Any,
        *verify_opts: VerifyOption,
    ) -> VerificationResult:
        """Verify the output produced under a contract.

        Callers may pass :func:`with_tier` to select a verification tier;
        default is TIER_OPTIMISTIC.  An invalid tier raises ``ValueError``
        before any HTTP request is issued.
        """
        cfg = _VerifyConfig()
        for opt in verify_opts:
            opt(cfg)
        if cfg.tier_set and cfg.tier_bad_val:
            raise ValueError(
                f'invalid verification tier: "{cfg.tier_bad_val}"'
            )
        body = {"contract_id": contract_id, "tier": cfg.tier, "output": output}
        data = await self._http.request("POST", "/v1/verify-output", json=body)
        return VerificationResult(
            contract_id=data["contract_id"],
            tier=data["tier"],
            passed=data["passed"],
            checks=data.get("checks", []),
        )

    async def settle(
        self,
        contract_id: str,
        *,
        idempotency_key: Optional[str] = None,
    ) -> SettleTicket:
        """Initiate settlement for a completed contract."""
        body: Dict[str, Any] = {"contract_id": contract_id}
        if idempotency_key:
            body["idempotency_key"] = idempotency_key

        data = await self._http.request("POST", "/v1/settle", json=body)
        return SettleTicket(
            ticket_id=data["ticket_id"],
            contract_id=data["contract_id"],
            status=data["status"],
        )

    async def dispute(
        self,
        contract_id: str,
        *,
        code: str,
        evidence: str,
    ) -> DisputeHandle:
        """File a dispute against a contract."""
        body = {"contract_id": contract_id, "code": code, "evidence": evidence}
        data = await self._http.request("POST", "/v1/dispute", json=body)
        return DisputeHandle(
            dispute_id=data["dispute_id"],
            contract_id=data["contract_id"],
            code=data["code"],
            state=data["state"],
        )

    async def wrap(
        self,
        rail: str,
        endpoint: str,
        payment: Money,
        *,
        body: Any = None,
        headers: Optional[dict] = None,
        method: str = "POST",
    ) -> WrapResult:
        """Execute a wrapped API call through TrustPlane's payment rail."""
        req_body: Dict[str, Any] = {
            "rail": rail,
            "endpoint": endpoint,
            "amount_cents": int(float(payment.amount) * 100),
            "currency": payment.currency,
            "method": method,
        }
        if body:
            req_body["body"] = body
        if headers:
            req_body["headers"] = headers

        data = await self._http.request("POST", "/v1/wrap", json=req_body)
        return WrapResult(
            wrap_id=data["wrap_id"],
            status=data["status"],
            rail=data["rail"],
            reputation_recorded=data["reputation_recorded"],
        )

    async def fetch(
        self,
        url: str,
        *,
        max_payment_cents: Optional[int] = None,
    ) -> dict:
        """Fetch data from a URL through TrustPlane."""
        body: Dict[str, Any] = {"url": url}
        if max_payment_cents:
            body["max_payment_cents"] = max_payment_cents

        return await self._http.request("POST", "/v1/fetch", json=body)
