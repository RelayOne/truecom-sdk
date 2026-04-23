"""Tests for the payment sub-client."""

from __future__ import annotations

from typing import Any

import pytest

from trustplane.errors import ValidationError
from trustplane.schemas import AuthorizationDecision


# ---------------------------------------------------------------------------
# pay() — high-level atomic create + authorize
# ---------------------------------------------------------------------------

class TestPay:
    @pytest.mark.asyncio
    async def test_pay_happy_path(self, mock_client, sample_payment_intent):
        mock_http = mock_client._http
        # First call: create_intent
        mock_http.request.side_effect = [
            sample_payment_intent,
            {
                "intent_id": "pi-001",
                "decision": "approved",
                "policy_results": [],
                "denial_reasons": [],
            },
        ]

        result = await mock_client.pay.pay(
            from_did="did:web:alice.example",
            to_did="did:web:bob.example",
            amount="25.00",
            currency="USD",
            description="Test",
        )

        assert result.intent_id == "pi-001"
        assert result.decision == AuthorizationDecision.APPROVED
        assert mock_http.request.call_count == 2

    @pytest.mark.asyncio
    async def test_pay_calls_create_then_authorize(self, mock_client, sample_payment_intent):
        mock_http = mock_client._http
        mock_http.request.side_effect = [
            sample_payment_intent,
            {
                "intent_id": "pi-001",
                "decision": "approved",
                "policy_results": [],
                "denial_reasons": [],
            },
        ]

        await mock_client.pay.pay(
            from_did="did:web:alice.example",
            to_did="did:web:bob.example",
            amount="25.00",
            currency="USD",
        )

        calls = mock_http.request.call_args_list
        assert calls[0][0] == ("POST", "/v1/payments/intents")
        assert calls[1][0] == ("POST", "/v1/payments/intents/pi-001/authorize")


# ---------------------------------------------------------------------------
# create_intent()
# ---------------------------------------------------------------------------

class TestCreateIntent:
    @pytest.mark.asyncio
    async def test_create_intent_returns_model(self, mock_client, sample_payment_intent):
        mock_client._http.request.return_value = sample_payment_intent
        intent = await mock_client.pay.create_intent(
            from_did="did:web:alice.example",
            to_did="did:web:bob.example",
            amount="25.00",
            currency="USD",
        )
        assert intent.intent_id == "pi-001"
        assert intent.amount == "25.00"
        assert intent.currency == "USD"


# ---------------------------------------------------------------------------
# Amount validation
# ---------------------------------------------------------------------------

class TestAmountValidation:
    @pytest.mark.asyncio
    async def test_negative_amount_rejected(self, mock_client):
        with pytest.raises(ValidationError, match="positive"):
            await mock_client.pay.create_intent(
                from_did="did:web:alice.example",
                to_did="did:web:bob.example",
                amount="-5.00",
                currency="USD",
            )

    @pytest.mark.asyncio
    async def test_zero_amount_rejected(self, mock_client):
        with pytest.raises(ValidationError, match="positive"):
            await mock_client.pay.create_intent(
                from_did="did:web:alice.example",
                to_did="did:web:bob.example",
                amount="0",
                currency="USD",
            )

    @pytest.mark.asyncio
    async def test_non_numeric_amount_rejected(self, mock_client):
        with pytest.raises(ValidationError, match="numeric"):
            await mock_client.pay.create_intent(
                from_did="did:web:alice.example",
                to_did="did:web:bob.example",
                amount="not-a-number",
                currency="USD",
            )


# ---------------------------------------------------------------------------
# Currency validation
# ---------------------------------------------------------------------------

class TestCurrencyValidation:
    @pytest.mark.asyncio
    async def test_valid_currency_accepted(self, mock_client, sample_payment_intent):
        mock_client._http.request.return_value = sample_payment_intent
        intent = await mock_client.pay.create_intent(
            from_did="did:web:alice.example",
            to_did="did:web:bob.example",
            amount="10.00",
            currency="eur",  # lowercase should be normalised
        )
        assert intent.currency == "USD"  # from mock response

    @pytest.mark.asyncio
    async def test_unknown_currency_rejected(self, mock_client):
        with pytest.raises(ValidationError, match="Unknown currency"):
            await mock_client.pay.create_intent(
                from_did="did:web:alice.example",
                to_did="did:web:bob.example",
                amount="10.00",
                currency="ZZZ",
            )

    @pytest.mark.asyncio
    async def test_invalid_currency_format_rejected(self, mock_client):
        with pytest.raises(ValidationError, match="3 or 4-letter"):
            await mock_client.pay.create_intent(
                from_did="did:web:alice.example",
                to_did="did:web:bob.example",
                amount="10.00",
                currency="US",
            )


# ---------------------------------------------------------------------------
# DID validation
# ---------------------------------------------------------------------------

class TestDIDValidation:
    @pytest.mark.asyncio
    async def test_invalid_from_did_rejected(self, mock_client):
        with pytest.raises(ValidationError, match="Invalid DID"):
            await mock_client.pay.create_intent(
                from_did="not-a-did",
                to_did="did:web:bob.example",
                amount="10.00",
                currency="USD",
            )

    @pytest.mark.asyncio
    async def test_invalid_to_did_rejected(self, mock_client):
        with pytest.raises(ValidationError, match="Invalid DID"):
            await mock_client.pay.create_intent(
                from_did="did:web:alice.example",
                to_did="bad-did-format",
                amount="10.00",
                currency="USD",
            )


# ---------------------------------------------------------------------------
# Error propagation
# ---------------------------------------------------------------------------

class TestErrorPropagation:
    @pytest.mark.asyncio
    async def test_http_error_propagates(self, mock_client):
        from trustplane.errors import AuthenticationError

        mock_client._http.request.side_effect = AuthenticationError("bad token")
        with pytest.raises(AuthenticationError):
            await mock_client.pay.create_intent(
                from_did="did:web:alice.example",
                to_did="did:web:bob.example",
                amount="10.00",
                currency="USD",
            )
