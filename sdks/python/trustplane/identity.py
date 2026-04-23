"""Identity management sub-client."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from trustplane.schemas import AgentIdentity, DelegationToken, PaginatedList

if TYPE_CHECKING:
    from trustplane.http import HttpClient


class AgentProvisionResult:
    """Result returned by :meth:`IdentityClient.provision`.

    The gateway ``POST /v1/agent/provision`` endpoint returns a credential
    bundle rather than an :class:`~trustplane.schemas.AgentIdentity` record,
    so this dedicated dataclass is used instead.
    """

    def __init__(
        self,
        spiffe_id: str,
        access_token: str,
        delegation_chain: Any,
        trust_tier: int,
        expires_at: str,
    ) -> None:
        self.spiffe_id = spiffe_id
        self.access_token = access_token
        self.delegation_chain = delegation_chain
        self.trust_tier = trust_tier
        self.expires_at = expires_at

    def __repr__(self) -> str:  # pragma: no cover
        return (
            f"AgentProvisionResult(spiffe_id={self.spiffe_id!r}, "
            f"trust_tier={self.trust_tier!r}, expires_at={self.expires_at!r})"
        )

    @classmethod
    def _from_dict(cls, data: dict[str, Any]) -> "AgentProvisionResult":
        return cls(
            spiffe_id=data["spiffe_id"],
            access_token=data["access_token"],
            delegation_chain=data.get("delegation_chain"),
            trust_tier=data.get("trust_tier", 0),
            expires_at=data.get("expires_at", ""),
        )


class IdentityClient:
    """Manage agent identities (DIDs, keys, delegations).

    Route mapping against the gateway (``crates/gateway/src/server.rs``):

    ============================================================  ==========================================
    Method                                                        Gateway route
    ============================================================  ==========================================
    :meth:`provision`                                             POST /v1/agent/provision
    :meth:`get`                                                   GET  /v1/identity/{agent_id}
    :meth:`revoke`                                                POST /v1/identity/revoke
    :meth:`reactivate`                                            POST /v1/identity/reactivate
    :meth:`rotate_keys`                                           POST /v1/identity/{agent_id}/rotate
    :meth:`create_delegation`                                     POST /v1/delegation
    :meth:`verify_delegation`                                     GET  /v1/delegation/{token_id}/verify
    ============================================================  ==========================================
    """

    def __init__(self, http: HttpClient) -> None:
        self._http = http

    # ------------------------------------------------------------------
    # Provisioning
    # ------------------------------------------------------------------

    async def provision(
        self,
        agent_name: str,
        scopes: list[str] | None = None,
        max_amount: float = 0.0,
        currency: str = "USD",
        org_id: str = "",
        vendor_allowlist: list[str] | None = None,
        mcc_restrictions: list[str] | None = None,
        velocity_limits: dict[str, Any] | None = None,
        time_window: dict[str, Any] | None = None,
    ) -> AgentProvisionResult:
        """Provision a new agent credential via ``POST /v1/agent/provision``.

        Parameters
        ----------
        agent_name:
            Slug-style name for the agent (``[a-z0-9][a-z0-9_-]{0,63}``).
        scopes:
            List of permission scopes to grant.  Defaults to an empty list.
        max_amount:
            Maximum per-payment amount the agent is permitted.
        currency:
            ISO 4217 currency code (default ``"USD"``).
        org_id:
            Organisation UUID.  When omitted the gateway uses the ``org_id``
            embedded in the caller's access token, so this field is optional.
        vendor_allowlist:
            Optional allowlist of vendor DIDs.
        mcc_restrictions:
            Optional list of MCC codes to restrict.
        velocity_limits:
            Optional velocity-limit configuration object.
        time_window:
            Optional time-window restriction object.

        Returns
        -------
        AgentProvisionResult
            Credential bundle including ``spiffe_id``, ``access_token``,
            ``delegation_chain``, ``trust_tier``, and ``expires_at``.
        """
        payload: dict[str, Any] = {
            "org_id": org_id,
            "agent_name": agent_name,
            "scopes": scopes or [],
            "max_amount": max_amount,
            "currency": currency,
        }
        if vendor_allowlist is not None:
            payload["vendor_allowlist"] = vendor_allowlist
        if mcc_restrictions is not None:
            payload["mcc_restrictions"] = mcc_restrictions
        if velocity_limits is not None:
            payload["velocity_limits"] = velocity_limits
        if time_window is not None:
            payload["time_window"] = time_window

        data = await self._http.request("POST", "/v1/agent/provision", json=payload)
        return AgentProvisionResult._from_dict(data)

    # ------------------------------------------------------------------
    # Identity CRUD
    # ------------------------------------------------------------------

    async def get(self, agent_id: str) -> AgentIdentity:
        """Retrieve an agent identity by UUID via ``GET /v1/identity/{agent_id}``.

        The gateway returns a JSON object with ``agent_id``, ``spiffe_id``,
        ``status``, ``selectors``, ``registered_by``, and ``created_at``.
        These are mapped onto :class:`~trustplane.schemas.AgentIdentity` using
        the ``spiffe_id`` as the ``did`` field (SPIFFE IDs are a DID analogue
        in this system).

        Parameters
        ----------
        agent_id:
            UUID of the agent to look up.
        """
        data = await self._http.request("GET", f"/v1/identity/{agent_id}")
        # Gateway response shape: {agent_id, spiffe_id, status, selectors,
        # registered_by, created_at}.  Map onto AgentIdentity best-effort.
        return AgentIdentity.model_validate(
            {
                "agent_id": str(data.get("agent_id", agent_id)),
                # spiffe_id is the closest analogue to a DID in this system
                "did": data.get("spiffe_id", f"spiffe://trustplane.io/agent/{agent_id}"),
                "org_id": data.get("registered_by", ""),
                "status": data.get("status", "active"),
                "created_at": data.get("created_at"),
            }
        )

    async def revoke(self, spiffe_id: str) -> dict[str, Any]:
        """Revoke an agent identity via ``POST /v1/identity/revoke``.

        Parameters
        ----------
        spiffe_id:
            The full SPIFFE ID of the agent to revoke
            (e.g. ``spiffe://trustplane.io/agent/<org>/<agent>``).

        Returns
        -------
        dict
            Raw gateway response containing ``spiffe_id``, ``status``,
            ``expires_in_secs``, and ``revoked_at``.
        """
        payload: dict[str, Any] = {"spiffe_id": spiffe_id}
        return await self._http.request("POST", "/v1/identity/revoke", json=payload)

    async def reactivate(self, spiffe_id: str) -> dict[str, Any]:
        """Remove a revocation for an agent via ``POST /v1/identity/reactivate``.

        Parameters
        ----------
        spiffe_id:
            The full SPIFFE ID of the agent to reactivate.

        Returns
        -------
        dict
            Raw gateway response containing ``spiffe_id``, ``status``, and
            ``reactivated_at``.
        """
        payload: dict[str, Any] = {"spiffe_id": spiffe_id}
        return await self._http.request("POST", "/v1/identity/reactivate", json=payload)

    async def rotate_keys(
        self,
        agent_id: str,
        key_type: str | None = None,
    ) -> dict[str, Any]:
        """Rotate the cryptographic keys of an agent via
        ``POST /v1/identity/{agent_id}/rotate``.

        Parameters
        ----------
        agent_id:
            UUID of the agent whose keys should be rotated.
        key_type:
            Key algorithm to use after rotation (e.g. ``"ed25519"``).
            Defaults to ``"ed25519"`` server-side when omitted.

        Returns
        -------
        dict
            Raw gateway response containing ``agent_id``, ``rotation_id``,
            ``key_type``, ``status``, and ``rotated_at``.
        """
        payload: dict[str, Any] = {}
        if key_type is not None:
            payload["key_type"] = key_type
        return await self._http.request(
            "POST", f"/v1/identity/{agent_id}/rotate", json=payload
        )

    # ------------------------------------------------------------------
    # Delegations
    # ------------------------------------------------------------------

    async def create_delegation(
        self,
        delegator_agent_id: str,
        delegate_agent_id: str,
        scopes: list[str],
        max_amount: float | None = None,
        currency: str | None = None,
        ttl_secs: int | None = None,
    ) -> dict[str, Any]:
        """Create a delegation token via ``POST /v1/delegation``.

        Parameters
        ----------
        delegator_agent_id:
            Agent ID (or SPIFFE ID) of the delegating agent.
        delegate_agent_id:
            Agent ID (or SPIFFE ID) of the agent receiving the delegation.
        scopes:
            List of scopes to delegate.  Must be non-empty.
        max_amount:
            Optional maximum payment amount the delegate may authorise.
        currency:
            ISO 4217 currency code for *max_amount*.
        ttl_secs:
            Token lifetime in seconds (default 3600 server-side).

        Returns
        -------
        dict
            Raw gateway response containing ``token_id``,
            ``delegator_agent_id``, ``delegate_agent_id``, ``scopes``,
            ``max_amount``, ``currency``, ``issued_at``, and ``expires_at``.
        """
        payload: dict[str, Any] = {
            "delegator_agent_id": delegator_agent_id,
            "delegate_agent_id": delegate_agent_id,
            "scopes": scopes,
        }
        if max_amount is not None:
            payload["max_amount"] = max_amount
        if currency is not None:
            payload["currency"] = currency
        if ttl_secs is not None:
            payload["ttl_secs"] = ttl_secs
        return await self._http.request("POST", "/v1/delegation", json=payload)

    async def verify_delegation(self, token_id: str) -> dict[str, Any]:
        """Verify a delegation token by UUID via
        ``GET /v1/delegation/{token_id}/verify``.

        Parameters
        ----------
        token_id:
            UUID of the delegation token to verify (the ``token_id`` field
            returned by :meth:`create_delegation`).

        Returns
        -------
        dict
            Raw gateway response containing ``token_id``, ``status``
            (``"active"`` | ``"revoked"`` | ``"expired"``), ``tenant_did``,
            ``scopes``, ``issued_at``, ``expires_at``, and optionally
            ``last_used_at`` and ``revoked_at``.
        """
        return await self._http.request(
            "GET", f"/v1/delegation/{token_id}/verify"
        )
