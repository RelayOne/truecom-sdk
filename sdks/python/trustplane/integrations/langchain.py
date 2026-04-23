"""LangChain tool integrations for TrustPlane.

Requires the ``langchain-core`` optional dependency::

    pip install trustplane[langchain]
"""

from __future__ import annotations

import asyncio
import json
from typing import Any, Type

try:
    from langchain_core.tools import BaseTool
    from pydantic import BaseModel, Field
except ImportError as exc:
    raise ImportError(
        "langchain-core is required for LangChain integration. "
        "Install with: pip install trustplane[langchain]"
    ) from exc

from trustplane.client import TrustplaneClient
from trustplane.errors import TrustplaneError


def _parse_input(raw: Any) -> dict[str, Any]:
    """Accept either a JSON string or a dict and return a dict."""
    if isinstance(raw, str):
        try:
            return json.loads(raw)
        except json.JSONDecodeError:
            return {"input": raw}
    if isinstance(raw, dict):
        return raw
    return {"input": str(raw)}


def _run_async(coro):
    """Run a coroutine from sync context, handling event loops gracefully."""
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        loop = None

    if loop and loop.is_running():
        # When called from an already-running event loop (e.g., Jupyter, nested async),
        # use a dedicated thread with its own event loop to avoid conflicts.
        import concurrent.futures
        def _run_in_new_loop():
            new_loop = asyncio.new_event_loop()
            try:
                return new_loop.run_until_complete(coro)
            finally:
                new_loop.close()
        with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
            return pool.submit(_run_in_new_loop).result()
    return asyncio.run(coro)


# ---------------------------------------------------------------------------
# Input schemas
# ---------------------------------------------------------------------------

class PayInput(BaseModel):
    from_did: str = Field(description="Sender DID (e.g. did:web:alice.example)")
    to_did: str = Field(description="Recipient DID")
    amount: str = Field(description="Payment amount as a string (e.g. '10.00')")
    currency: str = Field(description="ISO 4217 currency code (e.g. 'USD')")
    description: str = Field(default="", description="Optional payment description")


class DiscoverInput(BaseModel):
    capability: str = Field(default="", description="Capability to search for")
    query: str = Field(default="", description="Free-text search query")


class AuditQueryInput(BaseModel):
    actor_did: str = Field(default="", description="Filter by actor DID")
    action: str = Field(default="", description="Filter by action type")
    resource: str = Field(default="", description="Filter by resource")


# ---------------------------------------------------------------------------
# Tools
# ---------------------------------------------------------------------------

class TrustplanePayTool(BaseTool):
    """LangChain tool that executes a TrustPlane payment (create + authorize)."""

    name: str = "trustplane_pay"
    description: str = (
        "Execute an AI-agent payment through TrustPlane. "
        "Input must include from_did, to_did, amount, and currency."
    )
    args_schema: Type[BaseModel] = PayInput
    client: Any = None  # TrustplaneClient, typed as Any to avoid pydantic issues

    def _run(self, **kwargs: Any) -> str:
        parsed = _parse_input(kwargs) if not kwargs.get("from_did") else kwargs
        try:
            result = _run_async(
                self.client.pay.pay(
                    from_did=parsed["from_did"],
                    to_did=parsed["to_did"],
                    amount=parsed["amount"],
                    currency=parsed["currency"],
                    description=parsed.get("description", ""),
                )
            )
            return json.dumps(result.model_dump(mode="json"), default=str)
        except TrustplaneError as exc:
            return f"TrustPlane error: {exc.message}"
        except Exception as exc:
            return f"Error: {exc}"

    async def _arun(self, **kwargs: Any) -> str:
        parsed = _parse_input(kwargs) if not kwargs.get("from_did") else kwargs
        try:
            result = await self.client.pay.pay(
                from_did=parsed["from_did"],
                to_did=parsed["to_did"],
                amount=parsed["amount"],
                currency=parsed["currency"],
                description=parsed.get("description", ""),
            )
            return json.dumps(result.model_dump(mode="json"), default=str)
        except TrustplaneError as exc:
            return f"TrustPlane error: {exc.message}"
        except Exception as exc:
            return f"Error: {exc}"


class TrustplaneDiscoverTool(BaseTool):
    """LangChain tool that discovers agents in the TrustPlane registry."""

    name: str = "trustplane_discover"
    description: str = (
        "Discover AI agents registered in TrustPlane by capability or free-text query."
    )
    args_schema: Type[BaseModel] = DiscoverInput
    client: Any = None

    def _run(self, **kwargs: Any) -> str:
        parsed = _parse_input(kwargs) if not kwargs.get("capability") and not kwargs.get("query") else kwargs
        try:
            result = _run_async(
                self.client.registry.discover(
                    capability=parsed.get("capability") or None,
                    query=parsed.get("query") or None,
                )
            )
            return json.dumps(
                [item.model_dump(mode="json") for item in result.items], default=str
            )
        except TrustplaneError as exc:
            return f"TrustPlane error: {exc.message}"
        except Exception as exc:
            return f"Error: {exc}"

    async def _arun(self, **kwargs: Any) -> str:
        parsed = _parse_input(kwargs) if not kwargs.get("capability") and not kwargs.get("query") else kwargs
        try:
            result = await self.client.registry.discover(
                capability=parsed.get("capability") or None,
                query=parsed.get("query") or None,
            )
            return json.dumps(
                [item.model_dump(mode="json") for item in result.items], default=str
            )
        except TrustplaneError as exc:
            return f"TrustPlane error: {exc.message}"
        except Exception as exc:
            return f"Error: {exc}"


class TrustplaneAuditTool(BaseTool):
    """LangChain tool that queries the TrustPlane audit log."""

    name: str = "trustplane_audit"
    description: str = "Query the TrustPlane immutable audit log. Filter by actor, action, or resource."
    args_schema: Type[BaseModel] = AuditQueryInput
    client: Any = None

    def _run(self, **kwargs: Any) -> str:
        parsed = _parse_input(kwargs) if not any(kwargs.get(k) for k in ("actor_did", "action", "resource")) else kwargs
        try:
            result = _run_async(
                self.client.audit.query(
                    actor_did=parsed.get("actor_did") or None,
                    action=parsed.get("action") or None,
                    resource=parsed.get("resource") or None,
                )
            )
            return json.dumps(
                [item.model_dump(mode="json") for item in result.items], default=str
            )
        except TrustplaneError as exc:
            return f"TrustPlane error: {exc.message}"
        except Exception as exc:
            return f"Error: {exc}"

    async def _arun(self, **kwargs: Any) -> str:
        parsed = _parse_input(kwargs) if not any(kwargs.get(k) for k in ("actor_did", "action", "resource")) else kwargs
        try:
            result = await self.client.audit.query(
                actor_did=parsed.get("actor_did") or None,
                action=parsed.get("action") or None,
                resource=parsed.get("resource") or None,
            )
            return json.dumps(
                [item.model_dump(mode="json") for item in result.items], default=str
            )
        except TrustplaneError as exc:
            return f"TrustPlane error: {exc.message}"
        except Exception as exc:
            return f"Error: {exc}"


def create_trustplane_toolkit(client: TrustplaneClient) -> list[BaseTool]:
    """Factory that returns all TrustPlane LangChain tools wired to the given client."""
    return [
        TrustplanePayTool(client=client),
        TrustplaneDiscoverTool(client=client),
        TrustplaneAuditTool(client=client),
    ]
