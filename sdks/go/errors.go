package trustplane

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"time"
)

// TrustplaneError is the base error type for all SDK errors.
// Every error returned by the SDK either is a TrustplaneError or wraps one.
type TrustplaneError struct {
	// Code is the HTTP status code, or 0 for client-side errors.
	Code int `json:"code,omitempty"`
	// Message is a human-readable description.
	Message string `json:"message"`
	// RequestID is the server-assigned request identifier for support.
	RequestID string `json:"request_id,omitempty"`
	// Body is the raw response body, if available.
	Body json.RawMessage `json:"body,omitempty"`
}

func (e *TrustplaneError) Error() string {
	if e.RequestID != "" {
		return fmt.Sprintf("trustplane: %s (code=%d, request_id=%s)", e.Message, e.Code, e.RequestID)
	}
	return fmt.Sprintf("trustplane: %s (code=%d)", e.Message, e.Code)
}

// AuthenticationError indicates invalid or expired credentials (HTTP 401).
type AuthenticationError struct {
	TrustplaneError
}

func (e *AuthenticationError) Error() string {
	return "trustplane: authentication failed: " + e.Message
}

// AuthorizationError indicates insufficient permissions (HTTP 403).
type AuthorizationError struct {
	TrustplaneError
}

func (e *AuthorizationError) Error() string {
	return "trustplane: authorization denied: " + e.Message
}

// ValidationError indicates a malformed request (HTTP 400/422).
type ValidationError struct {
	TrustplaneError
	// Errors lists individual field-level validation errors.
	Errors []FieldError `json:"errors,omitempty"`
}

// FieldError describes a single field validation failure.
type FieldError struct {
	Field   string `json:"field"`
	Message string `json:"message"`
}

func (e *ValidationError) Error() string {
	return fmt.Sprintf("trustplane: validation error: %s (%d field errors)", e.Message, len(e.Errors))
}

// RateLimitError indicates the caller exceeded rate limits (HTTP 429).
type RateLimitError struct {
	TrustplaneError
	// RetryAfter is the recommended delay before retrying.
	RetryAfter time.Duration `json:"retry_after,omitempty"`
}

func (e *RateLimitError) Error() string {
	return fmt.Sprintf("trustplane: rate limit exceeded, retry after %s", e.RetryAfter)
}

// NetworkError indicates a connection or timeout failure.
type NetworkError struct {
	TrustplaneError
	// Cause is the underlying network error.
	Cause error
}

func (e *NetworkError) Error() string {
	if e.Cause != nil {
		return fmt.Sprintf("trustplane: network error: %s: %v", e.Message, e.Cause)
	}
	return "trustplane: network error: " + e.Message
}

func (e *NetworkError) Unwrap() error { return e.Cause }

// ServerError indicates an unexpected server-side failure (HTTP 5xx).
type ServerError struct {
	TrustplaneError
}

func (e *ServerError) Error() string {
	return fmt.Sprintf("trustplane: server error: %s (code=%d)", e.Message, e.Code)
}

// PolicyDeniedError indicates the policy engine denied the action.
type PolicyDeniedError struct {
	TrustplaneError
	// DenialReasons lists the reasons the policy denied the request.
	DenialReasons []string `json:"denial_reasons,omitempty"`
}

func (e *PolicyDeniedError) Error() string {
	return fmt.Sprintf("trustplane: policy denied: %s (%v)", e.Message, e.DenialReasons)
}

// ApprovalRequiredError indicates that HITL approval is needed before proceeding.
type ApprovalRequiredError struct {
	TrustplaneError
	// ApprovalID identifies the pending approval request.
	ApprovalID string `json:"approval_id,omitempty"`
}

func (e *ApprovalRequiredError) Error() string {
	return fmt.Sprintf("trustplane: approval required (approval_id=%s): %s", e.ApprovalID, e.Message)
}

// errorFromResponse constructs the appropriate typed error from an HTTP
// response status code, response headers, and decoded body.
func errorFromResponse(resp *http.Response, body []byte) error {
	var parsed struct {
		Error        string       `json:"error"`
		Message      string       `json:"message"`
		Type         string       `json:"type"`
		RequestID    string       `json:"request_id"`
		ApprovalID   string       `json:"approval_id"`
		DenialReasons []string    `json:"denial_reasons"`
		RetryAfter   *float64     `json:"retry_after"`
		Errors       []FieldError `json:"errors"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil {
		return &TrustplaneError{
			Code:    resp.StatusCode,
			Message: string(body),
		}
	}

	msg := parsed.Error
	if msg == "" {
		msg = parsed.Message
	}
	if msg == "" {
		msg = fmt.Sprintf("HTTP %d", resp.StatusCode)
	}

	base := TrustplaneError{
		Code:      resp.StatusCode,
		Message:   msg,
		RequestID: parsed.RequestID,
		Body:      json.RawMessage(body),
	}

	switch {
	// 202 with type=approval_required
	case resp.StatusCode == http.StatusAccepted && parsed.Type == "approval_required":
		return &ApprovalRequiredError{
			TrustplaneError: base,
			ApprovalID:      parsed.ApprovalID,
		}

	// 400, 422 — validation
	case resp.StatusCode == http.StatusBadRequest || resp.StatusCode == http.StatusUnprocessableEntity:
		return &ValidationError{
			TrustplaneError: base,
			Errors:          parsed.Errors,
		}

	// 401 — authentication
	case resp.StatusCode == http.StatusUnauthorized:
		return &AuthenticationError{TrustplaneError: base}

	// 403 — authorization or policy denied
	case resp.StatusCode == http.StatusForbidden:
		if parsed.Type == "policy_denied" {
			return &PolicyDeniedError{
				TrustplaneError: base,
				DenialReasons:   parsed.DenialReasons,
			}
		}
		return &AuthorizationError{TrustplaneError: base}

	// 429 — rate limit
	case resp.StatusCode == http.StatusTooManyRequests:
		retryAfter := 1 * time.Second
		if parsed.RetryAfter != nil {
			retryAfter = time.Duration(*parsed.RetryAfter * float64(time.Second))
		} else if h := resp.Header.Get("Retry-After"); h != "" {
			if secs, err := strconv.ParseFloat(h, 64); err == nil {
				retryAfter = time.Duration(secs * float64(time.Second))
			}
		}
		return &RateLimitError{
			TrustplaneError: base,
			RetryAfter:      retryAfter,
		}

	// 5xx — server error
	case resp.StatusCode >= 500:
		return &ServerError{TrustplaneError: base}
	}

	return &base
}
