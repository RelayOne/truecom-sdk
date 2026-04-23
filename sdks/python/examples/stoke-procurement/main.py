#!/usr/bin/env python3
"""Stoke procurement recipe — Python equivalent of the Go example.

Demonstrates a Stoke agent that procures a paid external service through
TrustPlane using the 3-step flow:

  1. Identify — obtain a cryptographic credential with spending controls
  2. Pay     — pay for the external service via TrustPlane's multi-rail settlement
  3. Audit   — land the receipt in the audit ledger for traceability

Usage::

    export TRUSTPLANE_API_URL=https://api.trustplane.example.com
    export TRUSTPLANE_API_KEY=tp_...
    python sdks/python/examples/stoke-procurement/main.py
"""

from __future__ import annotations

import asyncio
import logging
import os
import sys
import time

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s — %(message)s",
    datefmt="%Y-%m-%dT%H:%M:%S",
)
logger = logging.getLogger("stoke-procurement")


async def main() -> int:
    """Run the 3-step Stoke procurement mission."""
    # Late import so the script can be read without installing the package.
    from trustplane import (
        AuthenticationError,
        NetworkError,
        PolicyDeniedError,
        RateLimitError,
        TrustplaneClient,
        TrustplaneError,
    )

    api_url = os.environ.get("TRUSTPLANE_API_URL", "")
    api_key = os.environ.get("TRUSTPLANE_API_KEY", "")

    if not api_url or not api_key:
        logger.error(
            "TRUSTPLANE_API_URL and TRUSTPLANE_API_KEY environment variables must be set."
        )
        return 1

    async with TrustplaneClient(api_key=api_key, base_url=api_url) as tp:

        # ── Step 1: Identify ──────────────────────────────────────────
        # The Stoke agent identifies itself to TrustPlane, obtaining a
        # cryptographic credential with spending controls.
        logger.info("Step 1: Identifying Stoke agent with TrustPlane...")

        try:
            identity = await tp.identity.provision(
                name="stoke-procurement-agent",
                capabilities=["pay", "audit"],
                constraints={
                    "max_amount_cents": 100_00,  # $100 max per transaction
                    "currency": "USD",
                    "vendor_allowlist": ["did:web:cloud-api.example.com"],
                },
            )
        except AuthenticationError:
            logger.error("Authentication failed — verify TRUSTPLANE_API_KEY is valid.")
            return 1
        except NetworkError as exc:
            logger.error("Network error during identification: %s", exc)
            return 1
        except TrustplaneError as exc:
            logger.error("Identity provisioning failed: %s", exc)
            return 1

        logger.info(
            "  Agent identified: %s (trust tier: %s)",
            identity.did,
            getattr(identity, "trust_tier", "N/A"),
        )

        # ── Step 2: Pay ───────────────────────────────────────────────
        # The agent pays for the external service. TrustPlane handles
        # rail selection, compliance checks, and settlement.
        logger.info("Step 2: Paying for cloud API access...")

        reference_value = f"stoke-mission-{int(time.time())}"

        try:
            payment = await tp.pay.pay(
                from_did=identity.did,
                to_did="did:web:cloud-api.example.com",
                amount="25.00",
                currency="USD",
                description=f"Stoke procurement: {reference_value}",
                metadata={
                    "reference_type": "PURCHASE_ORDER",
                    "reference_value": reference_value,
                },
            )
        except PolicyDeniedError as exc:
            logger.error("Payment denied by policy: %s", exc.denial_reasons)
            return 1
        except RateLimitError as exc:
            retry_after = getattr(exc, "retry_after", "unknown")
            logger.warning("Rate limited — retry after %s seconds.", retry_after)
            return 1
        except TrustplaneError as exc:
            logger.error("Payment failed: %s", exc)
            return 1

        tx_id = getattr(payment, "transaction_id", None) or payment.intent_id
        rail = getattr(payment, "rail", "N/A")
        logger.info("  Payment settled: tx=%s rail=%s", tx_id, rail)

        # ── Step 3: Audit ─────────────────────────────────────────────
        # Query the audit ledger to confirm the receipt was recorded.
        # The audit record links back to the Stoke mission context
        # for end-to-end traceability.
        logger.info("Step 3: Verifying receipt in audit ledger...")

        try:
            audit_entries = await tp.audit.query(transaction_id=tx_id)
        except TrustplaneError as exc:
            logger.error("Audit query failed: %s", exc)
            return 1

        if not audit_entries.items:
            logger.warning("  No audit records found for tx %s", tx_id)
        else:
            logger.info(
                "  Audit records: %d record(s) for tx %s",
                len(audit_entries.items),
                tx_id,
            )
            first = audit_entries.items[0]
            record_hash = getattr(
                first, "record_hash", getattr(first, "hash", "N/A")
            )
            logger.info("  Receipt hash: %s", record_hash)

    logger.info("Stoke procurement mission complete.")
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
