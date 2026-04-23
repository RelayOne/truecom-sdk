"""Reputation sub-client."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from trustplane.schemas import PaginatedList, ReputationScore

if TYPE_CHECKING:
    from trustplane.http import HttpClient


class ReputationClient:
    """Query and manage agent reputation scores."""

    def __init__(self, http: HttpClient) -> None:
        self._http = http

    async def get_score(self, agent_did: str) -> ReputationScore:
        """Get the current reputation score for an agent."""
        data = await self._http.request("GET", f"/v1/reputation/{agent_did}")
        return ReputationScore.model_validate(data)

    async def get_history(
        self,
        agent_did: str,
        page: int = 1,
        page_size: int = 20,
    ) -> PaginatedList[ReputationScore]:
        """Get historical reputation scores for an agent."""
        params: dict[str, Any] = {"page": page, "page_size": page_size}
        data = await self._http.request(
            "GET", f"/v1/reputation/{agent_did}/history", params=params
        )
        items = [ReputationScore.model_validate(i) for i in data.get("items", [])]
        return PaginatedList[ReputationScore](
            items=items,
            total=data.get("total", len(items)),
            page=data.get("page", page),
            page_size=data.get("page_size", page_size),
            has_more=data.get("has_more", False),
        )

    async def submit_feedback(
        self,
        agent_did: str,
        score: float,
        reason: str = "",
        transaction_id: str | None = None,
    ) -> dict[str, Any]:
        """Submit reputation feedback for an agent.

        Parameters
        ----------
        agent_did:
            The DID of the agent being rated.
        score:
            A value between 0.0 and 1.0.
        reason:
            Human-readable justification.
        transaction_id:
            Optional related transaction / payment intent ID.
        """
        if not 0.0 <= score <= 1.0:
            raise ValueError("score must be between 0.0 and 1.0")
        payload: dict[str, Any] = {
            "agent_did": agent_did,
            "score": score,
        }
        if reason:
            payload["reason"] = reason
        if transaction_id:
            payload["transaction_id"] = transaction_id
        return await self._http.request("POST", "/v1/reputation/feedback", json=payload)

    async def dispute(
        self,
        agent_did: str,
        feedback_id: str,
        reason: str,
    ) -> dict[str, Any]:
        """Dispute a piece of reputation feedback."""
        payload: dict[str, Any] = {
            "feedback_id": feedback_id,
            "reason": reason,
        }
        return await self._http.request(
            "POST", f"/v1/reputation/{agent_did}/dispute", json=payload
        )
