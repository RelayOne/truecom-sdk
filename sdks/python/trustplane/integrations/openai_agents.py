"""OpenAI Agents SDK integration for TrustPlane.

Provides tool definitions compatible with the OpenAI Agents SDK
(``openai-agents``) function-calling interface.

No additional dependencies beyond the core SDK are required.
"""

from __future__ import annotations

import asyncio
import json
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


def create_trustplane_tools(client: TrustplaneClient) -> list[dict]:
    """Create OpenAI-compatible tool definitions for use with the Agents SDK.

    Returns a list of tool objects in the OpenAI ``tools`` schema format
    (type: "function" with nested function spec).
    """
    _ = client  # retained for future validation
    return [
        {
            "type": "function",
            "function": {
                "name": "trustplane_pay",
                "description": "Execute an AI-agent payment through TrustPlane",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "from_did": {
                            "type": "string",
                            "description": "Sender DID (e.g. did:web:alice.example)",
                        },
                        "to_did": {
                            "type": "string",
                            "description": "Recipient DID",
                        },
                        "amount": {
                            "type": "string",
                            "description": "Payment amount as a string (e.g. '10.00')",
                        },
                        "currency": {
                            "type": "string",
                            "description": "ISO 4217 currency code (e.g. 'USD')",
                        },
                        "description": {
                            "type": "string",
                            "description": "Optional payment description",
                        },
                    },
                    "required": ["from_did", "to_did", "amount", "currency"],
                },
            },
        },
        {
            "type": "function",
            "function": {
                "name": "trustplane_discover",
                "description": "Discover AI agents registered in TrustPlane by capability or query",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "capability": {
                            "type": "string",
                            "description": "Capability to search for",
                        },
                        "query": {
                            "type": "string",
                            "description": "Free-text search query",
                        },
                    },
                    "required": [],
                },
            },
        },
        {
            "type": "function",
            "function": {
                "name": "trustplane_audit",
                "description": "Query the TrustPlane immutable audit log",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "actor_did": {
                            "type": "string",
                            "description": "Filter by actor DID",
                        },
                        "action": {
                            "type": "string",
                            "description": "Filter by action type",
                        },
                        "resource": {
                            "type": "string",
                            "description": "Filter by resource",
                        },
                    },
                    "required": [],
                },
            },
        },
    ]


async def handle_tool_call(
    client: TrustplaneClient, name: str, arguments: dict[str, Any]
) -> str:
    """Route an OpenAI Agents SDK tool call to the appropriate TrustPlane method.

    Use this as the handler inside your agent's tool-call dispatch loop::

        result = await handle_tool_call(tp_client, call.name, call.arguments)
    """
    try:
        if name == "trustplane_pay":
            result = await client.pay.pay(
                from_did=arguments["from_did"],
                to_did=arguments["to_did"],
                amount=arguments["amount"],
                currency=arguments["currency"],
                description=arguments.get("description", ""),
            )
            return json.dumps(result.model_dump(mode="json"), default=str)
        elif name == "trustplane_discover":
            result = await client.registry.discover(
                capability=arguments.get("capability") or None,
                query=arguments.get("query") or None,
            )
            return json.dumps(
                [r.model_dump(mode="json") for r in result.items], default=str
            )
        elif name == "trustplane_audit":
            result = await client.audit.query(
                actor_did=arguments.get("actor_did") or None,
                action=arguments.get("action") or None,
                resource=arguments.get("resource") or None,
            )
            return json.dumps(
                [e.model_dump(mode="json") for e in result.items], default=str
            )
        return json.dumps({"error": f"Unknown function: {name}"})
    except TrustplaneError as exc:
        return json.dumps({"error": exc.message})
    except Exception as exc:
        return json.dumps({"error": str(exc)})


def handle_tool_call_sync(
    client: TrustplaneClient, name: str, arguments: dict[str, Any]
) -> str:
    """Synchronous wrapper around :func:`handle_tool_call`."""
    return _run_async(handle_tool_call(client, name, arguments))
