"""Top-level TrustplaneClient — the main entry point for the SDK."""

from __future__ import annotations

import re
from typing import Any

from trustplane.dpop import generate_keypair
from trustplane.errors import ValidationError
from trustplane.http import HttpClient

_API_KEY_RE = re.compile(r"^tp_(test_)?[a-zA-Z0-9]{16,}$")
_DEFAULT_BASE_URL = "https://api.trustplane.com"


class TrustplaneClient:
    """TrustPlane SDK client.

    Usage::

        async with TrustplaneClient(api_key="tp_test_abc123...", org_id="org-1") as tp:
            result = await tp.pay.pay(
                from_did="did:web:alice.example",
                to_did="did:web:bob.example",
                amount="10.00",
                currency="USD",
            )
    """

    def __init__(
        self,
        api_key: str,
        org_id: str,
        base_url: str = _DEFAULT_BASE_URL,
        timeout: float = 30.0,
        max_retries: int = 3,
    ) -> None:
        # Validate api_key
        if not api_key or not _API_KEY_RE.match(api_key):
            raise ValidationError(
                "api_key must start with 'tp_' or 'tp_test_' followed by at least 16 alphanumeric characters",
                errors=[{"field": "api_key"}],
            )
        if not org_id or not org_id.strip():
            raise ValidationError(
                "org_id must be a non-empty string",
                errors=[{"field": "org_id"}],
            )

        self.api_key = api_key
        self.org_id = org_id
        self.base_url = base_url

        # Generate a per-session DPoP key pair
        self._dpop_key = generate_keypair()

        self._http = HttpClient(
            base_url=base_url,
            api_key=api_key,
            dpop_key=self._dpop_key,
            timeout=timeout,
            max_retries=max_retries,
        )

        # Lazily-initialised sub-clients
        self._identity: Any = None
        self._pay: Any = None
        self._audit: Any = None
        self._registry: Any = None
        self._reputation: Any = None
        self._delegation: Any = None
        self._primitives: Any = None

    # -- sub-client properties -----------------------------------------------

    @property
    def identity(self):
        """Identity management sub-client."""
        if self._identity is None:
            from trustplane.identity import IdentityClient

            self._identity = IdentityClient(self._http)
        return self._identity

    @property
    def pay(self):
        """Payment sub-client."""
        if self._pay is None:
            from trustplane.pay import PaymentClient

            self._pay = PaymentClient(self._http)
        return self._pay

    @property
    def audit(self):
        """Audit trail sub-client."""
        if self._audit is None:
            from trustplane.audit import AuditClient

            self._audit = AuditClient(self._http)
        return self._audit

    @property
    def registry(self):
        """Registry sub-client."""
        if self._registry is None:
            from trustplane.registry import RegistryClient

            self._registry = RegistryClient(self._http)
        return self._registry

    @property
    def reputation(self):
        """Reputation sub-client."""
        if self._reputation is None:
            from trustplane.reputation import ReputationClient

            self._reputation = ReputationClient(self._http)
        return self._reputation

    @property
    def delegation(self):
        """Delegation sub-client."""
        if self._delegation is None:
            from trustplane.delegation import DelegationClient

            self._delegation = DelegationClient(self._http)
        return self._delegation

    @property
    def primitives(self):
        """Primitives sub-client (find, hire, verify, settle, dispute, wrap, fetch)."""
        if self._primitives is None:
            from trustplane.primitives import PrimitivesClient

            self._primitives = PrimitivesClient(self._http)
        return self._primitives

    # -- async context manager -----------------------------------------------

    async def __aenter__(self) -> TrustplaneClient:
        return self

    async def __aexit__(self, exc_type, exc_val, exc_tb) -> None:
        await self.close()

    async def close(self) -> None:
        """Close the underlying HTTP session."""
        await self._http.close()
