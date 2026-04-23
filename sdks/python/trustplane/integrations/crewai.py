"""CrewAI tool integrations for TrustPlane.

Requires the ``crewai`` optional dependency::

    pip install trustplane[crewai]
"""

from __future__ import annotations

import asyncio
import json
from typing import Any

from trustplane.client import TrustplaneClient
from trustplane.errors import TrustplaneError


def _run_async(coro):
    """Run a coroutine from sync context, handling nested event loops."""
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


def create_payment_tool(client: TrustplaneClient):
    """Create a CrewAI-compatible payment tool backed by TrustPlane.

    Uses the ``@tool`` decorator pattern from crewai.
    """
    try:
        from crewai.tools import tool
    except ImportError as exc:
        raise ImportError(
            "crewai is required for CrewAI integration. "
            "Install with: pip install trustplane[crewai]"
        ) from exc

    @tool("TrustPlane Payment")
    def trustplane_payment(
        from_did: str,
        to_did: str,
        amount: str,
        currency: str,
        description: str = "",
    ) -> str:
        """Execute an AI-agent payment through TrustPlane.

        Args:
            from_did: Sender DID (e.g. did:web:alice.example)
            to_did: Recipient DID
            amount: Payment amount as a string (e.g. '10.00')
            currency: ISO 4217 currency code (e.g. 'USD')
            description: Optional payment description
        """
        try:
            result = _run_async(
                client.pay.pay(
                    from_did=from_did,
                    to_did=to_did,
                    amount=amount,
                    currency=currency,
                    description=description,
                )
            )
            return json.dumps(result.model_dump(mode="json"), default=str)
        except TrustplaneError as exc:
            return f"TrustPlane error: {exc.message}"
        except Exception as exc:
            return f"Error: {exc}"

    return trustplane_payment


def create_discovery_tool(client: TrustplaneClient):
    """Create a CrewAI-compatible agent discovery tool backed by TrustPlane."""
    try:
        from crewai.tools import tool
    except ImportError as exc:
        raise ImportError(
            "crewai is required for CrewAI integration. "
            "Install with: pip install trustplane[crewai]"
        ) from exc

    @tool("TrustPlane Discovery")
    def trustplane_discover(
        capability: str = "",
        query: str = "",
    ) -> str:
        """Discover AI agents registered in TrustPlane by capability or free-text query.

        Args:
            capability: Capability to search for
            query: Free-text search query
        """
        try:
            result = _run_async(
                client.registry.discover(
                    capability=capability or None,
                    query=query or None,
                )
            )
            return json.dumps(
                [item.model_dump(mode="json") for item in result.items], default=str
            )
        except TrustplaneError as exc:
            return f"TrustPlane error: {exc.message}"
        except Exception as exc:
            return f"Error: {exc}"

    return trustplane_discover


class TrustplaneCrewMixin:
    """Mixin for CrewAI agents that provides TrustPlane tools.

    Usage::

        class MyAgent(TrustplaneCrewMixin):
            def __init__(self, client: TrustplaneClient):
                self.tp_client = client

            def get_tools(self):
                return self.trustplane_tools()
    """

    tp_client: TrustplaneClient

    def trustplane_tools(self) -> list:
        """Return all TrustPlane CrewAI tools wired to ``self.tp_client``."""
        return [
            create_payment_tool(self.tp_client),
            create_discovery_tool(self.tp_client),
        ]
