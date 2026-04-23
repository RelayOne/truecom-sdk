"""TrustPlane SDK exception hierarchy with HTTP status code mapping."""

from __future__ import annotations

from typing import Any


class TrustplaneError(Exception):
    """Base exception for all TrustPlane SDK errors."""

    def __init__(self, message: str, status_code: int | None = None, body: Any = None) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.body = body

    def __repr__(self) -> str:
        return f"{self.__class__.__name__}(message={self.message!r}, status_code={self.status_code})"


class AuthenticationError(TrustplaneError):
    """Raised on 401 — invalid or expired credentials."""

    def __init__(self, message: str = "Authentication failed", body: Any = None) -> None:
        super().__init__(message, status_code=401, body=body)


class AuthorizationError(TrustplaneError):
    """Raised on 403 — insufficient permissions."""

    def __init__(self, message: str = "Authorization denied", body: Any = None) -> None:
        super().__init__(message, status_code=403, body=body)


class ValidationError(TrustplaneError):
    """Raised on 400/422 — request validation failed."""

    def __init__(
        self,
        message: str = "Validation error",
        errors: list[dict[str, Any]] | None = None,
        body: Any = None,
    ) -> None:
        super().__init__(message, status_code=422, body=body)
        self.errors = errors or []


class RateLimitError(TrustplaneError):
    """Raised on 429 — rate limit exceeded."""

    def __init__(
        self,
        message: str = "Rate limit exceeded",
        retry_after: float | None = None,
        body: Any = None,
    ) -> None:
        super().__init__(message, status_code=429, body=body)
        self.retry_after = retry_after


class NetworkError(TrustplaneError):
    """Raised on connection / timeout failures."""

    def __init__(self, message: str = "Network error", cause: Exception | None = None) -> None:
        super().__init__(message, status_code=None)
        self.__cause__ = cause


class ServerError(TrustplaneError):
    """Raised on 5xx responses."""

    def __init__(
        self,
        message: str = "Server error",
        status_code: int = 500,
        body: Any = None,
    ) -> None:
        super().__init__(message, status_code=status_code, body=body)


class PolicyDeniedError(TrustplaneError):
    """Raised when a policy engine denies the action."""

    def __init__(
        self,
        message: str = "Policy denied",
        denial_reasons: list[str] | None = None,
        body: Any = None,
    ) -> None:
        super().__init__(message, status_code=403, body=body)
        self.denial_reasons = denial_reasons or []


class ApprovalRequiredError(TrustplaneError):
    """Raised when human-in-the-loop approval is needed."""

    def __init__(
        self,
        message: str = "Approval required",
        approval_id: str | None = None,
        body: Any = None,
    ) -> None:
        super().__init__(message, status_code=202, body=body)
        self.approval_id = approval_id


# ---------------------------------------------------------------------------
# HTTP status code -> exception mapping
# ---------------------------------------------------------------------------

_STATUS_MAP: dict[int, type[TrustplaneError]] = {
    400: ValidationError,
    401: AuthenticationError,
    403: AuthorizationError,
    422: ValidationError,
    429: RateLimitError,
    500: ServerError,
    502: ServerError,
    503: ServerError,
    504: ServerError,
}


def error_from_response(status_code: int, body: Any) -> TrustplaneError:
    """Build the appropriate exception from an HTTP response."""
    message = ""
    if isinstance(body, dict):
        message = body.get("error", body.get("message", ""))
    if not message:
        message = f"HTTP {status_code}"

    # Special sub-cases inside 403
    if status_code == 403 and isinstance(body, dict):
        if body.get("type") == "policy_denied":
            return PolicyDeniedError(
                message=message,
                denial_reasons=body.get("denial_reasons", []),
                body=body,
            )

    # Special sub-case 202 approval required
    if status_code == 202 and isinstance(body, dict) and body.get("type") == "approval_required":
        return ApprovalRequiredError(
            message=message,
            approval_id=body.get("approval_id"),
            body=body,
        )

    cls = _STATUS_MAP.get(status_code, TrustplaneError)

    if cls is RateLimitError:
        retry_after = None
        if isinstance(body, dict):
            raw = body.get("retry_after")
            if raw is not None:
                retry_after = float(raw)
        return RateLimitError(message=message, retry_after=retry_after, body=body)

    if cls is ValidationError:
        errors = body.get("errors", []) if isinstance(body, dict) else []
        return ValidationError(message=message, errors=errors, body=body)

    if cls is ServerError:
        return ServerError(message=message, status_code=status_code, body=body)

    return cls(message=message, body=body) if issubclass(cls, (AuthenticationError, AuthorizationError)) else TrustplaneError(message=message, status_code=status_code, body=body)
