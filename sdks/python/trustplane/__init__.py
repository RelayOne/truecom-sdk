"""TrustPlane SDK — AI agent payment infrastructure."""

from trustplane.client import TrustplaneClient
from trustplane.errors import (
    ApprovalRequiredError,
    AuthenticationError,
    AuthorizationError,
    NetworkError,
    PolicyDeniedError,
    RateLimitError,
    ServerError,
    TrustplaneError,
    ValidationError,
)
from trustplane.primitives import (
    DisputeHandle,
    HireResult,
    Money,
    PrimitivesClient,
    Provider,
    SettleTicket,
    TIER_ARBITRATION,
    TIER_CHALLENGED,
    TIER_OPTIMISTIC,
    VerificationResult,
    VerifyOption,
    with_tier,
    WrapResult,
)

__all__ = [
    "TrustplaneClient",
    "TrustplaneError",
    "AuthenticationError",
    "AuthorizationError",
    "ValidationError",
    "RateLimitError",
    "NetworkError",
    "ServerError",
    "PolicyDeniedError",
    "ApprovalRequiredError",
    "DisputeHandle",
    "HireResult",
    "Money",
    "PrimitivesClient",
    "Provider",
    "SettleTicket",
    "TIER_OPTIMISTIC",
    "TIER_CHALLENGED",
    "TIER_ARBITRATION",
    "VerificationResult",
    "VerifyOption",
    "with_tier",
    "WrapResult",
]

__version__ = "0.1.0"
