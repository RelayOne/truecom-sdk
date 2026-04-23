"""Delegation sub-client with scope attenuation enforcement."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from trustplane.errors import ValidationError
from trustplane.schemas import DelegationToken, PaginatedList

if TYPE_CHECKING:
    from trustplane.http import HttpClient


def _validate_scope_attenuation(parent_scopes: list[str], child_scopes: list[str]) -> None:
    """Ensure child scopes are a subset of parent scopes (attenuation only, no escalation)."""
    parent_set = set(parent_scopes)
    child_set = set(child_scopes)

    # Each child scope must be covered by a parent scope.
    # We support wildcard matching: "payments:*" covers "payments:read", "payments:write".
    for cs in child_set:
        if cs in parent_set:
            continue
        # Check wildcard parents
        matched = False
        for ps in parent_set:
            if ps.endswith(":*"):
                prefix = ps[:-1]  # "payments:"
                if cs.startswith(prefix):
                    matched = True
                    break
            if ps == "*":
                matched = True
                break
        if not matched:
            raise ValidationError(
                f"Scope escalation denied: '{cs}' not covered by parent scopes {parent_scopes}",
                errors=[{"field": "scopes", "scope": cs}],
            )


class DelegationClient:
    """Create, verify, and manage delegation tokens."""

    def __init__(self, http: HttpClient) -> None:
        self._http = http

    async def create(
        self,
        issuer_did: str,
        subject_did: str,
        scopes: list[str],
        duration_seconds: int = 3600,
        constraints: dict[str, Any] | None = None,
        parent_token: str | None = None,
    ) -> DelegationToken:
        """Create a delegation token.

        If *parent_token* is provided, the requested *scopes* are validated
        against the parent token's scopes to enforce attenuation (no escalation).
        """
        payload: dict[str, Any] = {
            "issuer_did": issuer_did,
            "subject_did": subject_did,
            "scopes": scopes,
            "duration_seconds": duration_seconds,
        }
        if constraints:
            payload["constraints"] = constraints
        if parent_token:
            # Verify the parent first, then enforce attenuation
            parent = await self.verify(parent_token)
            _validate_scope_attenuation(parent.scopes, scopes)
            payload["parent_token"] = parent_token

        data = await self._http.request("POST", "/v1/delegations", json=payload)
        return DelegationToken.model_validate(data)

    async def verify(self, token: str) -> DelegationToken:
        """Verify a delegation token and return the decoded record."""
        data = await self._http.request(
            "POST", "/v1/delegations/verify", json={"token": token}
        )
        return DelegationToken.model_validate(data)

    async def revoke(self, token_id: str, reason: str = "") -> dict[str, Any]:
        """Revoke a delegation token by its ID."""
        payload: dict[str, Any] = {}
        if reason:
            payload["reason"] = reason
        return await self._http.request(
            "POST", f"/v1/delegations/{token_id}/revoke", json=payload
        )

    async def list_active(
        self,
        issuer_did: str | None = None,
        subject_did: str | None = None,
        page: int = 1,
        page_size: int = 20,
    ) -> PaginatedList[DelegationToken]:
        """List active delegation tokens."""
        params: dict[str, Any] = {"page": page, "page_size": page_size}
        if issuer_did:
            params["issuer_did"] = issuer_did
        if subject_did:
            params["subject_did"] = subject_did
        data = await self._http.request("GET", "/v1/delegations", params=params)
        items = [DelegationToken.model_validate(i) for i in data.get("items", [])]
        return PaginatedList[DelegationToken](
            items=items,
            total=data.get("total", len(items)),
            page=data.get("page", page),
            page_size=data.get("page_size", page_size),
            has_more=data.get("has_more", False),
        )
