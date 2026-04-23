"""Pydantic models for the TrustPlane API surface."""

from __future__ import annotations

import re
from datetime import datetime
from enum import Enum
from typing import Any, Generic, TypeVar

from pydantic import BaseModel, ConfigDict, Field, field_validator

T = TypeVar("T")


# ---------------------------------------------------------------------------
# Enums
# ---------------------------------------------------------------------------

class PaymentStatus(str, Enum):
    PENDING = "pending"
    AUTHORIZED = "authorized"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"


class AuthorizationDecision(str, Enum):
    APPROVED = "approved"
    DENIED = "denied"
    PENDING_APPROVAL = "pending_approval"


# ---------------------------------------------------------------------------
# Core models
# ---------------------------------------------------------------------------

class AgentIdentity(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    agent_id: str = Field(..., min_length=1)
    did: str = Field(..., pattern=r"^did:[a-z]+:.+$")
    org_id: str = Field(..., min_length=1)
    name: str = Field(default="")
    public_key_jwk: dict[str, Any] | None = None
    capabilities: list[str] = Field(default_factory=list)
    status: str = Field(default="active")
    created_at: datetime | None = None
    updated_at: datetime | None = None


class PaymentIntent(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    intent_id: str = Field(default="")
    from_did: str = Field(..., pattern=r"^did:[a-z]+:.+$")
    to_did: str = Field(..., pattern=r"^did:[a-z]+:.+$")
    amount: str = Field(...)
    currency: str = Field(..., min_length=3, max_length=3)
    description: str = Field(default="")
    metadata: dict[str, Any] = Field(default_factory=dict)
    status: PaymentStatus = Field(default=PaymentStatus.PENDING)
    created_at: datetime | None = None
    updated_at: datetime | None = None

    @field_validator("amount")
    @classmethod
    def validate_amount(cls, v: str) -> str:
        try:
            val = float(v)
        except (TypeError, ValueError):
            raise ValueError("amount must be a numeric string")
        if val <= 0:
            raise ValueError("amount must be positive")
        return v

    @field_validator("currency")
    @classmethod
    def validate_currency(cls, v: str) -> str:
        v = v.upper()
        if not re.match(r"^[A-Z]{3,4}$", v):
            raise ValueError("currency must be a 3 or 4-letter code")
        return v


class AuthorizationResult(BaseModel):
    intent_id: str
    decision: AuthorizationDecision
    policy_results: list[PolicyResult] = Field(default_factory=list)
    approval_id: str | None = None
    denial_reasons: list[str] = Field(default_factory=list)
    authorized_at: datetime | None = None


class PolicyResult(BaseModel):
    policy_id: str
    policy_name: str = ""
    passed: bool
    message: str = ""
    details: dict[str, Any] = Field(default_factory=dict)


class AuditEntry(BaseModel):
    entry_id: str
    sequence: int = 0
    timestamp: datetime
    actor_did: str
    action: str
    resource: str = ""
    details: dict[str, Any] = Field(default_factory=dict)
    hash: str = ""
    previous_hash: str = ""
    signature: str = ""


class ReputationScore(BaseModel):
    agent_did: str
    score: float = Field(ge=0.0, le=1.0)
    confidence: float = Field(ge=0.0, le=1.0, default=0.0)
    factors: dict[str, float] = Field(default_factory=dict)
    history_length: int = 0
    last_updated: datetime | None = None


class DelegationToken(BaseModel):
    token_id: str
    issuer_did: str
    subject_did: str
    scopes: list[str] = Field(default_factory=list)
    constraints: dict[str, Any] = Field(default_factory=dict)
    expires_at: datetime
    issued_at: datetime | None = None
    token: str = ""
    parent_token_id: str | None = None


class RegistryEntry(BaseModel):
    agent_id: str
    did: str
    name: str = ""
    description: str = ""
    org_id: str = ""
    capabilities: list[str] = Field(default_factory=list)
    endpoints: dict[str, str] = Field(default_factory=dict)
    reputation_score: float | None = None
    status: str = "active"
    registered_at: datetime | None = None


class ServiceInfo(BaseModel):
    service_id: str
    name: str
    description: str = ""
    endpoint: str
    capabilities: list[str] = Field(default_factory=list)
    status: str = "active"
    registered_at: datetime | None = None


class PaginatedList(BaseModel, Generic[T]):
    items: list[T] = Field(default_factory=list)
    total: int = 0
    page: int = 1
    page_size: int = 20
    has_more: bool = False
