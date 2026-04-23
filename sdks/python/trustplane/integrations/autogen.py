"""AutoGen integration for TrustPlane.

Provides function definitions and an executor for use with AutoGen's
``AssistantAgent`` tool-calling interface.

Requires no additional dependencies beyond the core SDK.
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


def create_trustplane_functions(client: TrustplaneClient) -> list[dict]:
    """Create AutoGen function definitions for TrustPlane tools.

    Returns a list of OpenAI-compatible function schemas that can be passed
    to an AutoGen ``AssistantAgent`` via ``llm_config["functions"]``.
    """
    _ = client  # retained for future validation
    return [
        {
            "name": "trustplane_pay",
            "description": "Make a payment through TrustPlane",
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
        {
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
        {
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
    ]


def create_trustplane_executor(client: TrustplaneClient):
    """Create a function executor that routes AutoGen function calls to TrustPlane.

    Returns an async callable ``(name, arguments) -> str`` suitable for use
    as an AutoGen function map entry.
    """

    async def execute(name: str, arguments: dict[str, Any]) -> str:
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

    return execute


def create_trustplane_executor_sync(client: TrustplaneClient):
    """Create a synchronous function executor for environments without async support.

    Returns a callable ``(name, arguments) -> str``.
    """
    _async_executor = create_trustplane_executor(client)

    def execute(name: str, arguments: dict[str, Any]) -> str:
        return _run_async(_async_executor(name, arguments))

    return execute
