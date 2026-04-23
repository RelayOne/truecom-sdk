"""DSPy module integrations for TrustPlane.

Provides DSPy-compatible modules that wrap TrustPlane operations,
returning results as simple dictionaries (no dependency on DSPy's
``Prediction`` class at import time).

Requires the ``dspy-ai`` optional dependency::

    pip install trustplane[dspy]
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


def _make_prediction(**kwargs: Any) -> Any:
    """Create a DSPy Prediction if available, otherwise return a dict."""
    try:
        import dspy

        return dspy.Prediction(**kwargs)
    except ImportError:
        return kwargs


class TrustplanePay:
    """DSPy module for TrustPlane payments.

    Usage::

        pay = TrustplanePay(client=tp_client)
        prediction = pay.forward(
            from_did="did:web:alice.example",
            to_did="did:web:bob.example",
            amount="10.00",
            currency="USD",
        )
        print(prediction.result)  # or prediction["result"] if dspy not installed
    """

    def __init__(self, client: TrustplaneClient) -> None:
        self.client = client

    def forward(
        self,
        from_did: str,
        to_did: str,
        amount: str,
        currency: str,
        description: str = "",
    ) -> Any:
        """Execute a TrustPlane payment and return the result as a Prediction."""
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
            return _make_prediction(
                result=result.model_dump(mode="json"),
                success=True,
                error=None,
            )
        except TrustplaneError as exc:
            return _make_prediction(
                result=None,
                success=False,
                error=exc.message,
            )
        except Exception as exc:
            return _make_prediction(
                result=None,
                success=False,
                error=str(exc),
            )

    def __call__(self, **kwargs: Any) -> Any:
        """Allow calling the module directly (DSPy convention)."""
        return self.forward(**kwargs)


class TrustplaneDiscover:
    """DSPy module for TrustPlane agent discovery.

    Usage::

        discover = TrustplaneDiscover(client=tp_client)
        prediction = discover.forward(capability="payment")
        print(prediction.results)
    """

    def __init__(self, client: TrustplaneClient) -> None:
        self.client = client

    def forward(
        self,
        capability: Optional[str] = None,
        query: Optional[str] = None,
    ) -> Any:
        """Discover agents and return results as a Prediction."""
        try:
            result = _run_async(
                self.client.registry.discover(
                    capability=capability or None,
                    query=query or None,
                )
            )
            items = [item.model_dump(mode="json") for item in result.items]
            return _make_prediction(
                results=items,
                count=len(items),
                success=True,
                error=None,
            )
        except TrustplaneError as exc:
            return _make_prediction(
                results=[],
                count=0,
                success=False,
                error=exc.message,
            )
        except Exception as exc:
            return _make_prediction(
                results=[],
                count=0,
                success=False,
                error=str(exc),
            )

    def __call__(self, **kwargs: Any) -> Any:
        return self.forward(**kwargs)


class TrustplaneAudit:
    """DSPy module for querying the TrustPlane audit log.

    Usage::

        audit = TrustplaneAudit(client=tp_client)
        prediction = audit.forward(actor_did="did:web:alice.example")
        print(prediction.entries)
    """

    def __init__(self, client: TrustplaneClient) -> None:
        self.client = client

    def forward(
        self,
        actor_did: Optional[str] = None,
        action: Optional[str] = None,
        resource: Optional[str] = None,
    ) -> Any:
        """Query the audit log and return entries as a Prediction."""
        try:
            result = _run_async(
                self.client.audit.query(
                    actor_did=actor_did or None,
                    action=action or None,
                    resource=resource or None,
                )
            )
            entries = [item.model_dump(mode="json") for item in result.items]
            return _make_prediction(
                entries=entries,
                count=len(entries),
                success=True,
                error=None,
            )
        except TrustplaneError as exc:
            return _make_prediction(
                entries=[],
                count=0,
                success=False,
                error=exc.message,
            )
        except Exception as exc:
            return _make_prediction(
                entries=[],
                count=0,
                success=False,
                error=str(exc),
            )

    def __call__(self, **kwargs: Any) -> Any:
        return self.forward(**kwargs)
