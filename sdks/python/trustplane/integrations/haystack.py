"""Haystack component integrations for TrustPlane.

Provides pipeline components compatible with Haystack 2.x's
``@component`` decorator pattern.

Requires the ``haystack-ai`` optional dependency::

    pip install trustplane[haystack]
"""

from __future__ import annotations

import asyncio
import json
from typing import Any, Optional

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


class TrustplanePayComponent:
    """Haystack component for TrustPlane payments.

    Integrates with Haystack 2.x pipelines as a custom component.
    Call ``run()`` with payment parameters to execute a payment
    through TrustPlane.

    Usage::

        pay = TrustplanePayComponent(client=tp_client)
        result = pay.run(
            from_did="did:web:alice.example",
            to_did="did:web:bob.example",
            amount="10.00",
            currency="USD",
        )
    """

    # Haystack 2.x component protocol
    component_type = "TrustplanePayComponent"

    def __init__(self, client: TrustplaneClient) -> None:
        self.client = client

    def run(
        self,
        from_did: str,
        to_did: str,
        amount: str,
        currency: str,
        description: str = "",
    ) -> dict[str, Any]:
        """Execute a TrustPlane payment synchronously.

        Returns a dict with key ``result`` containing the payment response,
        or key ``error`` if the operation failed.
        """
        try:
            result = _run_async(
                self.client.pay.pay(
                    from_did=from_did,
                    to_did=to_did,
                    amount=amount,
                    currency=currency,
                    description=description,
                )
            )
            return {"result": result.model_dump(mode="json")}
        except TrustplaneError as exc:
            return {"error": {"message": exc.message, "status_code": exc.status_code}}
        except Exception as exc:
            return {"error": {"message": str(exc), "status_code": None}}


class TrustplaneDiscoverComponent:
    """Haystack component for TrustPlane agent discovery.

    Usage::

        discover = TrustplaneDiscoverComponent(client=tp_client)
        result = discover.run(capability="payment")
    """

    component_type = "TrustplaneDiscoverComponent"

    def __init__(self, client: TrustplaneClient) -> None:
        self.client = client

    def run(
        self,
        capability: Optional[str] = None,
        query: Optional[str] = None,
    ) -> dict[str, Any]:
        """Discover agents in the TrustPlane registry.

        Returns a dict with key ``results`` containing a list of agent records,
        or key ``error`` if the operation failed.
        """
        try:
            result = _run_async(
                self.client.registry.discover(
                    capability=capability or None,
                    query=query or None,
                )
            )
            return {
                "results": [item.model_dump(mode="json") for item in result.items]
            }
        except TrustplaneError as exc:
            return {"error": {"message": exc.message, "status_code": exc.status_code}}
        except Exception as exc:
            return {"error": {"message": str(exc), "status_code": None}}


class TrustplaneAuditComponent:
    """Haystack component for querying the TrustPlane audit log.

    Usage::

        audit = TrustplaneAuditComponent(client=tp_client)
        result = audit.run(actor_did="did:web:alice.example")
    """

    component_type = "TrustplaneAuditComponent"

    def __init__(self, client: TrustplaneClient) -> None:
        self.client = client

    def run(
        self,
        actor_did: Optional[str] = None,
        action: Optional[str] = None,
        resource: Optional[str] = None,
    ) -> dict[str, Any]:
        """Query the TrustPlane audit log.

        Returns a dict with key ``entries`` containing a list of audit entries,
        or key ``error`` if the operation failed.
        """
        try:
            result = _run_async(
                self.client.audit.query(
                    actor_did=actor_did or None,
                    action=action or None,
                    resource=resource or None,
                )
            )
            return {
                "entries": [item.model_dump(mode="json") for item in result.items]
            }
        except TrustplaneError as exc:
            return {"error": {"message": exc.message, "status_code": exc.status_code}}
        except Exception as exc:
            return {"error": {"message": str(exc), "status_code": None}}
