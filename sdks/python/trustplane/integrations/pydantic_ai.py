"""Pydantic AI integration for TrustPlane.

Requires the ``pydantic-ai`` optional dependency::

    pip install trustplane[pydantic-ai]
"""

from __future__ import annotations

import asyncio
import json
from dataclasses import dataclass, field
from typing import Any, Callable, Coroutine, Optional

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


# ---------------------------------------------------------------------------
# Hook result types
# ---------------------------------------------------------------------------


@dataclass
class HookResult:
    """Result of a TrustPlane hook invocation."""

    allowed: bool
    reason: Optional[str] = None
    modified_args: Optional[dict[str, Any]] = None
    metadata: Optional[dict[str, Any]] = None


@dataclass
class PaymentResult:
    """Result of a TrustPlane payment execution."""

    success: bool
    authorization_token: Optional[str] = None
    receipt: Optional[dict[str, Any]] = None
    settlement_status: Optional[str] = None
    error: Optional[str] = None


# ---------------------------------------------------------------------------
# TrustPlane Hooks for Pydantic AI
# ---------------------------------------------------------------------------


class TrustPlaneHooks:
    """TrustPlane hooks for Pydantic AI agents.

    Wraps tool calls with identity provisioning, authorization checks,
    spending limits, and audit logging.

    Usage with Pydantic AI::

        from pydantic_ai import Agent
        from trustplane.client import TrustplaneClient
        from trustplane.integrations.pydantic_ai import TrustPlaneHooks

        client = TrustplaneClient(base_url="https://gw.trustplane.io")
        hooks = TrustPlaneHooks(
            client=client,
            agent_name="my-agent",
            max_auto_approve=500.0,
            currency="USD",
        )

        agent = Agent("openai:gpt-4o", ...)

        @agent.tool
        async def make_payment(to: str, amount: float, currency: str) -> str:
            check = await hooks.before_tool_call(
                tool_name="make_payment",
                args={"to": to, "amount": amount, "currency": currency},
            )
            if not check.allowed:
                return f"Blocked: {check.reason}"

            result = await hooks.execute_payment(to=to, amount=amount, currency=currency)
            await hooks.after_tool_call(
                tool_name="make_payment",
                result=result,
            )
            return json.dumps(result.__dict__ if hasattr(result, '__dict__') else result)
    """

    def __init__(
        self,
        client: TrustplaneClient,
        agent_name: str,
        scopes: Optional[list[str]] = None,
        max_auto_approve: float = 100.0,
        currency: str = "USD",
        payment_tools: Optional[list[str]] = None,
        blocked_tools: Optional[list[str]] = None,
        audit_all: bool = True,
    ) -> None:
        self._client = client
        self._agent_name = agent_name
        self._scopes = scopes or ["tools:execute", "payments:create"]
        self._max_auto_approve = max_auto_approve
        self._currency = currency
        self._payment_tools = set(payment_tools or [])
        self._blocked_tools = set(blocked_tools or [])
        self._audit_all = audit_all
        self._credential: Any = None

    async def _ensure_credential(self) -> Any:
        """Ensure we have a valid, non-expired credential."""
        if self._credential is not None:
            from datetime import datetime, timezone

            if self._credential.expires_at > datetime.now(timezone.utc):
                return self._credential

        self._credential = await self._client.identify(
            name=self._agent_name,
            scopes=self._scopes,
            max_amount=self._max_auto_approve,
            currency=self._currency,
        )
        return self._credential

    async def before_tool_call(
        self,
        tool_name: str,
        args: dict[str, Any],
    ) -> HookResult:
        """Pre-flight check before a tool call.

        Enforces:
        - Tool blocklist
        - Identity provisioning
        - Spending limits for payment tools
        """
        # Check blocklist.
        if tool_name in self._blocked_tools:
            return HookResult(
                allowed=False,
                reason=f"Tool '{tool_name}' is blocked by TrustPlane policy",
            )

        # Ensure credential.
        try:
            credential = await self._ensure_credential()
        except TrustplaneError as exc:
            return HookResult(
                allowed=False,
                reason=f"TrustPlane credential error: {exc}",
            )

        # Check spending limits for payment tools.
        if tool_name in self._payment_tools:
            amount = args.get("amount")
            if amount is not None:
                try:
                    amount_val = float(amount)
                except (TypeError, ValueError):
                    amount_val = 0.0
                if amount_val > self._max_auto_approve:
                    return HookResult(
                        allowed=False,
                        reason=(
                            f"Amount {amount_val} {self._currency} exceeds "
                            f"auto-approve limit of {self._max_auto_approve} {self._currency}"
                        ),
                        metadata={"requires_hitl": True},
                    )

        return HookResult(
            allowed=True,
            modified_args=args,
            metadata={
                "trustplane_agent": self._agent_name,
                "trustplane_spiffe_id": getattr(credential, "spiffe_id", None),
                "trustplane_tier": getattr(credential, "tier", None),
                "tool_name": tool_name,
            },
        )

    async def after_tool_call(
        self,
        tool_name: str,
        result: Any,
    ) -> None:
        """Post-flight logging after a tool call.

        Logs the tool invocation to the TrustPlane audit trail.
        """
        if not self._audit_all:
            return

        try:
            await self._client.audit(
                agent_name=self._agent_name,
                action=f"tool_call:{tool_name}",
                result_summary=str(result)[:500],
            )
        except Exception:
            # Audit logging is best-effort.
            pass

    async def execute_payment(
        self,
        to: str,
        amount: float,
        currency: str,
        reference: Optional[str] = None,
    ) -> PaymentResult:
        """Execute a payment through TrustPlane.

        Handles credential provisioning, authorization, and settlement.
        """
        # Ensure credential.
        try:
            credential = await self._ensure_credential()
        except TrustplaneError as exc:
            return PaymentResult(success=False, error=f"Credential error: {exc}")

        # Check spending limit.
        if amount > self._max_auto_approve:
            return PaymentResult(
                success=False,
                error=(
                    f"Amount {amount} {currency} exceeds auto-approve "
                    f"limit of {self._max_auto_approve} {self._currency}"
                ),
            )

        # Execute payment.
        try:
            result = await self._client.pay(
                credential=credential,
                to=to,
                amount=str(amount),
                currency=currency,
                reference=reference or "pydantic-ai-payment",
            )
            return PaymentResult(
                success=True,
                authorization_token=getattr(result, "authorization_token", None),
                receipt=getattr(result, "receipt", None),
                settlement_status=getattr(result, "settlement_status", None),
            )
        except TrustplaneError as exc:
            return PaymentResult(success=False, error=f"Payment error: {exc}")

    def wrap_tool(
        self,
        tool_name: str,
        func: Callable[..., Coroutine[Any, Any, Any]],
    ) -> Callable[..., Coroutine[Any, Any, Any]]:
        """Decorator that wraps an async tool function with TrustPlane hooks.

        Usage::

            @hooks.wrap_tool("my_tool", my_tool_func)
            async def my_tool_func(arg1: str, arg2: int) -> str:
                ...

        Or programmatically::

            wrapped = hooks.wrap_tool("my_tool", my_tool_func)
        """
        hooks = self

        async def wrapped(**kwargs: Any) -> Any:
            check = await hooks.before_tool_call(tool_name, kwargs)
            if not check.allowed:
                return {"error": check.reason, "blocked": True}

            result = await func(**kwargs)

            await hooks.after_tool_call(tool_name, result)
            return result

        wrapped.__name__ = getattr(func, "__name__", tool_name)
        wrapped.__doc__ = getattr(func, "__doc__", None)
        return wrapped


def create_hooks(
    client: TrustplaneClient,
    agent_name: str,
    max_auto_approve: float = 100.0,
    currency: str = "USD",
    payment_tools: Optional[list[str]] = None,
    blocked_tools: Optional[list[str]] = None,
) -> TrustPlaneHooks:
    """Create a TrustPlane hooks instance for Pydantic AI.

    Args:
        client: TrustPlane client instance.
        agent_name: Name for the agent identity.
        max_auto_approve: Maximum amount for auto-approved payments.
        currency: Currency for limit checks.
        payment_tools: Tool names that involve payments.
        blocked_tools: Tool names that should be blocked.
    """
    return TrustPlaneHooks(
        client=client,
        agent_name=agent_name,
        max_auto_approve=max_auto_approve,
        currency=currency,
        payment_tools=payment_tools,
        blocked_tools=blocked_tools,
    )
