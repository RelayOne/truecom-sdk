#!/usr/bin/env python3
"""Basic TrustPlane payment example.

Run with::

    export TRUSTPLANE_API_KEY="tp_test_..."
    export TRUSTPLANE_ORG_ID="org-..."
    python examples/basic_payment.py
"""

from __future__ import annotations

import asyncio
import os
import sys


async def main() -> None:
    # Late import so the example can be read without installing the package
    from trustplane import (
        ApprovalRequiredError,
        PolicyDeniedError,
        TrustplaneClient,
        TrustplaneError,
    )

    api_key = os.environ.get("TRUSTPLANE_API_KEY", "")
    org_id = os.environ.get("TRUSTPLANE_ORG_ID", "")

    if not api_key or not org_id:
        print(
            "Set TRUSTPLANE_API_KEY and TRUSTPLANE_ORG_ID environment variables.",
            file=sys.stderr,
        )
        sys.exit(1)

    async with TrustplaneClient(api_key=api_key, org_id=org_id) as tp:
        # ---------------------------------------------------------------
        # 1. Provision an agent identity
        # ---------------------------------------------------------------
        print("Provisioning agent identity...")
        identity = await tp.identity.provision(
            name="demo-agent",
            capabilities=["payments", "audit"],
        )
        print(f"  Agent ID : {identity.agent_id}")
        print(f"  DID      : {identity.did}")

        # ---------------------------------------------------------------
        # 2. Discover payment-capable agents in the registry
        # ---------------------------------------------------------------
        print("\nDiscovering payment-capable agents...")
        agents = await tp.registry.discover(capability="payments")
        for agent in agents.items:
            print(f"  {agent.name} ({agent.did}) — score {agent.reputation_score}")

        # ---------------------------------------------------------------
        # 3. Execute a payment
        # ---------------------------------------------------------------
        recipient_did = agents.items[0].did if agents.items else "did:web:merchant.example"

        print(f"\nPaying {recipient_did} 10.00 USD...")
        try:
            result = await tp.pay.pay(
                from_did=identity.did,
                to_did=recipient_did,
                amount="10.00",
                currency="USD",
                description="Demo payment from basic_payment.py",
            )
            print(f"  Decision: {result.decision.value}")
            print(f"  Intent  : {result.intent_id}")
        except PolicyDeniedError as exc:
            print(f"  DENIED: {exc.denial_reasons}")
        except ApprovalRequiredError as exc:
            print(f"  APPROVAL REQUIRED — approval_id: {exc.approval_id}")

        # ---------------------------------------------------------------
        # 4. Query the audit log
        # ---------------------------------------------------------------
        print("\nRecent audit entries:")
        entries = await tp.audit.query(actor_did=identity.did)
        for entry in entries.items:
            print(f"  [{entry.timestamp}] {entry.action} — {entry.resource}")

        # ---------------------------------------------------------------
        # 5. Check reputation
        # ---------------------------------------------------------------
        print(f"\nReputation for {identity.did}:")
        try:
            score = await tp.reputation.get_score(identity.did)
            print(f"  Score     : {score.score:.2f}")
            print(f"  Confidence: {score.confidence:.2f}")
        except TrustplaneError as exc:
            print(f"  (not available: {exc.message})")

    print("\nDone.")


if __name__ == "__main__":
    asyncio.run(main())
