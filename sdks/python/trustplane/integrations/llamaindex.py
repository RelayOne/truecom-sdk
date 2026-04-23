"""LlamaIndex tool integrations for TrustPlane.

Provides ``FunctionTool``-compatible classes that can be plugged into a
LlamaIndex ``QueryEngine`` or ``AgentRunner``.

Requires the ``llama-index-core`` optional dependency::

    pip install trustplane[llamaindex]
"""

from __future__ import annotations

import asyncio
import json
from dataclasses import dataclass, field
from typing import Any

from trustplane.client import TrustplaneClient
from trustplane.errors import TrustplaneError


def _run_async(coro):
    """Run a coroutine from sync context, handling event loops gracefully."""
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        loop = None

    if loop and loop.is_running():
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


@dataclass
class ToolMetadata:
    """Minimal metadata container compatible with LlamaIndex's ToolMetadata."""

    name: str = ""
    description: str = ""
    fn_schema: Any = None


@dataclass
class TrustplanePayTool:
    """LlamaIndex tool for TrustPlane payments.

    Usage::

        from trustplane.integrations.llamaindex import TrustplanePayTool
        tool = TrustplanePayTool(client=tp_client)
        result = await tool.acall('{"from_did": "...", "to_did": "...", "amount": "10.00", "currency": "USD"}')
    """

    client: TrustplaneClient = field(repr=False)
    metadata: ToolMetadata = field(
        default_factory=lambda: ToolMetadata(
            name="trustplane_pay",
            description=(
                "Execute an AI-agent payment through TrustPlane. "
                "Input must be a JSON object with from_did, to_did, amount, and currency."
            ),
        )
    )

    def call(self, input: str, **kwargs: Any) -> str:
        """Synchronous tool invocation."""
        return _run_async(self.acall(input, **kwargs))

    async def acall(self, input: str, **kwargs: Any) -> str:
        """Asynchronous tool invocation."""
        parsed = _parse_input(input)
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
            return json.dumps({"error": exc.message})
        except KeyError as exc:
            return json.dumps({"error": f"Missing required field: {exc}"})
        except Exception as exc:
            return json.dumps({"error": str(exc)})


@dataclass
class TrustplaneDiscoverTool:
    """LlamaIndex tool for TrustPlane agent discovery.

    Usage::

        tool = TrustplaneDiscoverTool(client=tp_client)
        result = await tool.acall('{"capability": "payment"}')
    """

    client: TrustplaneClient = field(repr=False)
    metadata: ToolMetadata = field(
        default_factory=lambda: ToolMetadata(
            name="trustplane_discover",
            description=(
                "Discover AI agents registered in TrustPlane by capability or free-text query."
            ),
        )
    )

    def call(self, input: str, **kwargs: Any) -> str:
        """Synchronous tool invocation."""
        return _run_async(self.acall(input, **kwargs))

    async def acall(self, input: str, **kwargs: Any) -> str:
        """Asynchronous tool invocation."""
        parsed = _parse_input(input)
        try:
            result = await self.client.registry.discover(
                capability=parsed.get("capability") or None,
                query=parsed.get("query") or None,
            )
            return json.dumps(
                [item.model_dump(mode="json") for item in result.items], default=str
            )
        except TrustplaneError as exc:
            return json.dumps({"error": exc.message})
        except Exception as exc:
            return json.dumps({"error": str(exc)})


@dataclass
class TrustplaneAuditTool:
    """LlamaIndex tool for querying the TrustPlane audit log.

    Usage::

        tool = TrustplaneAuditTool(client=tp_client)
        result = await tool.acall('{"actor_did": "did:web:alice.example"}')
    """

    client: TrustplaneClient = field(repr=False)
    metadata: ToolMetadata = field(
        default_factory=lambda: ToolMetadata(
            name="trustplane_audit",
            description="Query the TrustPlane immutable audit log. Filter by actor, action, or resource.",
        )
    )

    def call(self, input: str, **kwargs: Any) -> str:
        """Synchronous tool invocation."""
        return _run_async(self.acall(input, **kwargs))

    async def acall(self, input: str, **kwargs: Any) -> str:
        """Asynchronous tool invocation."""
        parsed = _parse_input(input)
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
            return json.dumps({"error": exc.message})
        except Exception as exc:
            return json.dumps({"error": str(exc)})


def create_trustplane_tools(client: TrustplaneClient) -> list:
    """Factory that returns all TrustPlane LlamaIndex tools wired to the given client."""
    return [
        TrustplanePayTool(client=client),
        TrustplaneDiscoverTool(client=client),
        TrustplaneAuditTool(client=client),
    ]
