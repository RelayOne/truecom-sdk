"""Payment sub-client."""

from __future__ import annotations

import re
from typing import TYPE_CHECKING, Any

from trustplane.errors import ValidationError
from trustplane.schemas import AuthorizationResult, PaymentIntent, PaginatedList

if TYPE_CHECKING:
    from trustplane.http import HttpClient

# ISO 4217 commonly-used currency codes (non-exhaustive but covers majors)
_KNOWN_CURRENCIES = {
    "AED", "AFN", "ALL", "AMD", "ANG", "AOA", "ARS", "AUD", "AWG", "AZN",
    "BAM", "BBD", "BDT", "BGN", "BHD", "BIF", "BMD", "BND", "BOB", "BRL",
    "BSD", "BTN", "BWP", "BYN", "BZD", "CAD", "CDF", "CHF", "CLP", "CNY",
    "COP", "CRC", "CUP", "CVE", "CZK", "DJF", "DKK", "DOP", "DZD", "EGP",
    "ERN", "ETB", "EUR", "FJD", "FKP", "GBP", "GEL", "GHS", "GIP", "GMD",
    "GNF", "GTQ", "GYD", "HKD", "HNL", "HRK", "HTG", "HUF", "IDR", "ILS",
    "INR", "IQD", "IRR", "ISK", "JMD", "JOD", "JPY", "KES", "KGS", "KHR",
    "KMF", "KPW", "KRW", "KWD", "KYD", "KZT", "LAK", "LBP", "LKR", "LRD",
    "LSL", "LYD", "MAD", "MDL", "MGA", "MKD", "MMK", "MNT", "MOP", "MRU",
    "MUR", "MVR", "MWK", "MXN", "MYR", "MZN", "NAD", "NGN", "NIO", "NOK",
    "NPR", "NZD", "OMR", "PAB", "PEN", "PGK", "PHP", "PKR", "PLN", "PYG",
    "QAR", "RON", "RSD", "RUB", "RWF", "SAR", "SBD", "SCR", "SDG", "SEK",
    "SGD", "SHP", "SLE", "SOS", "SRD", "SSP", "STN", "SVC", "SYP", "SZL",
    "THB", "TJS", "TMT", "TND", "TOP", "TRY", "TTD", "TWD", "TZS", "UAH",
    "UGX", "USD", "UYU", "UZS", "VES", "VND", "VUV", "WST", "XAF", "XCD",
    "XOF", "XPF", "YER", "ZAR", "ZMW", "ZWL",
    # Crypto placeholders
    "BTC", "ETH", "USDC", "USDT",
}

_DID_RE = re.compile(r"^did:[a-z]+:.+$")


def _validate_amount(amount: str) -> None:
    try:
        val = float(amount)
    except (TypeError, ValueError):
        raise ValidationError("amount must be a numeric string", errors=[{"field": "amount"}])
    if val <= 0:
        raise ValidationError("amount must be positive", errors=[{"field": "amount"}])


def _validate_currency(currency: str) -> str:
    currency = currency.upper()
    if not re.match(r"^[A-Z]{3,4}$", currency):
        raise ValidationError(
            "currency must be a 3 or 4-letter code (ISO 4217 or stablecoin)",
            errors=[{"field": "currency"}],
        )
    if currency not in _KNOWN_CURRENCIES:
        raise ValidationError(
            f"Unknown currency: {currency}",
            errors=[{"field": "currency"}],
        )
    return currency


def _validate_did(did: str, field: str = "did") -> None:
    if not _DID_RE.match(did):
        raise ValidationError(
            f"Invalid DID format for {field}: {did}",
            errors=[{"field": field}],
        )


class PaymentClient:
    """Create, authorize, and manage payment intents."""

    def __init__(self, http: HttpClient) -> None:
        self._http = http

    async def create_intent(
        self,
        from_did: str,
        to_did: str,
        amount: str,
        currency: str,
        description: str = "",
        metadata: dict[str, Any] | None = None,
    ) -> PaymentIntent:
        """Create a payment intent (does NOT authorize it yet)."""
        _validate_did(from_did, "from_did")
        _validate_did(to_did, "to_did")
        _validate_amount(amount)
        currency = _validate_currency(currency)

        payload: dict[str, Any] = {
            "from_did": from_did,
            "to_did": to_did,
            "amount": amount,
            "currency": currency,
        }
        if description:
            payload["description"] = description
        if metadata:
            payload["metadata"] = metadata

        data = await self._http.request("POST", "/v1/payments/intents", json=payload)
        return PaymentIntent.model_validate(data)

    async def authorize(self, intent_id: str) -> AuthorizationResult:
        """Authorize a previously created payment intent."""
        data = await self._http.request(
            "POST", f"/v1/payments/intents/{intent_id}/authorize"
        )
        return AuthorizationResult.model_validate(data)

    async def get_intent(self, intent_id: str) -> PaymentIntent:
        """Retrieve a payment intent by ID."""
        data = await self._http.request("GET", f"/v1/payments/intents/{intent_id}")
        return PaymentIntent.model_validate(data)

    async def list_intents(
        self,
        page: int = 1,
        page_size: int = 20,
        status: str | None = None,
    ) -> PaginatedList[PaymentIntent]:
        """List payment intents."""
        params: dict[str, Any] = {"page": page, "page_size": page_size}
        if status:
            params["status"] = status
        data = await self._http.request("GET", "/v1/payments/intents", params=params)
        items = [PaymentIntent.model_validate(i) for i in data.get("items", [])]
        return PaginatedList[PaymentIntent](
            items=items,
            total=data.get("total", len(items)),
            page=data.get("page", page),
            page_size=data.get("page_size", page_size),
            has_more=data.get("has_more", False),
        )

    async def cancel(self, intent_id: str, reason: str = "") -> PaymentIntent:
        """Cancel a pending payment intent."""
        payload: dict[str, Any] = {}
        if reason:
            payload["reason"] = reason
        data = await self._http.request(
            "POST", f"/v1/payments/intents/{intent_id}/cancel", json=payload
        )
        return PaymentIntent.model_validate(data)

    async def pay(
        self,
        from_did: str,
        to_did: str,
        amount: str,
        currency: str,
        description: str = "",
        metadata: dict[str, Any] | None = None,
    ) -> AuthorizationResult:
        """High-level atomic create + authorize in one call."""
        intent = await self.create_intent(
            from_did=from_did,
            to_did=to_did,
            amount=amount,
            currency=currency,
            description=description,
            metadata=metadata,
        )
        return await self.authorize(intent.intent_id)
