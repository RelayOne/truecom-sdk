package trustplane

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"net/http"
	"sync"
	"time"
)

const (
	defaultBaseURL = "https://api.trustplane.com"
	defaultTimeout = 30 * time.Second
	userAgent      = "trustplane-go/1.0.0"

	// Retry configuration.
	maxRetries     = 3
	baseRetryDelay = 500 * time.Millisecond
	maxRetryDelay  = 30 * time.Second

	// Circuit breaker configuration.
	cbFailureThreshold = 5
	cbResetTimeout     = 30 * time.Second
)

// circuitState represents the state of the circuit breaker.
type circuitState int

const (
	circuitClosed circuitState = iota
	circuitOpen
	circuitHalfOpen
)

// circuitBreaker implements a simple circuit breaker pattern to avoid
// hammering an unhealthy backend.
type circuitBreaker struct {
	mu             sync.Mutex
	state          circuitState
	failures       int
	lastFailure    time.Time
	threshold      int
	resetTimeout   time.Duration
}

func newCircuitBreaker() *circuitBreaker {
	return &circuitBreaker{
		threshold:    cbFailureThreshold,
		resetTimeout: cbResetTimeout,
	}
}

// allow returns true if the circuit breaker permits a request.
func (cb *circuitBreaker) allow() bool {
	cb.mu.Lock()
	defer cb.mu.Unlock()

	switch cb.state {
	case circuitClosed:
		return true
	case circuitOpen:
		if time.Since(cb.lastFailure) >= cb.resetTimeout {
			cb.state = circuitHalfOpen
			return true
		}
		return false
	case circuitHalfOpen:
		return true
	}
	return false
}

// recordSuccess records a successful request, closing the circuit.
func (cb *circuitBreaker) recordSuccess() {
	cb.mu.Lock()
	defer cb.mu.Unlock()
	cb.failures = 0
	cb.state = circuitClosed
}

// recordFailure records a failed request, potentially opening the circuit.
func (cb *circuitBreaker) recordFailure() {
	cb.mu.Lock()
	defer cb.mu.Unlock()
	cb.failures++
	cb.lastFailure = time.Now()
	if cb.failures >= cb.threshold {
		cb.state = circuitOpen
	}
}

// httpClient wraps the standard http.Client with DPoP proof auto-attach,
// retry logic for transient failures (429, 503), exponential backoff, and
// circuit breaker protection.
type httpClient struct {
	client      *http.Client
	baseURL     string
	apiKey      string
	orgID       string
	dpop        *dpopProver
	cb          *circuitBreaker
	accessToken string
	tokenExpiry time.Time
	tokenMu     sync.Mutex
	exchangeURL string
}

// newHTTPClient creates a configured httpClient.
func newHTTPClient(apiKey, orgID, baseURL string, timeout time.Duration, client *http.Client, dpop *dpopProver) *httpClient {
	if client == nil {
		client = &http.Client{Timeout: timeout}
	}
	if baseURL == "" {
		baseURL = defaultBaseURL
	}
	return &httpClient{
		client:      client,
		baseURL:     baseURL,
		apiKey:      apiKey,
		orgID:       orgID,
		dpop:        dpop,
		cb:          newCircuitBreaker(),
		exchangeURL: baseURL + "/v1/auth/apikey-exchange",
	}
}

// ensureAccessToken returns a valid access token, exchanging the API key if
// the cached token is missing or expired.
func (h *httpClient) ensureAccessToken(ctx context.Context) (string, error) {
	h.tokenMu.Lock()
	defer h.tokenMu.Unlock()
	if h.accessToken != "" && time.Now().Before(h.tokenExpiry) {
		return h.accessToken, nil
	}
	return h.doExchange(ctx)
}

// exchangeResponse is the JSON response body from POST /v1/auth/apikey-exchange.
type exchangeResponse struct {
	AccessToken string `json:"access_token"`
	ExpiresIn   int    `json:"expires_in"`
}

// doExchange calls /v1/auth/apikey-exchange to trade the API key for an
// access token. Must be called with tokenMu held.
func (h *httpClient) doExchange(ctx context.Context) (string, error) {
	if h.dpop == nil {
		return "", &AuthenticationError{
			TrustplaneError: TrustplaneError{Message: "trustplane: DPoP prover required for API key exchange"},
		}
	}

	proof, err := h.dpop.GenerateProof("POST", h.exchangeURL, h.apiKey)
	if err != nil {
		return "", &AuthenticationError{
			TrustplaneError: TrustplaneError{Message: fmt.Sprintf("trustplane: failed to generate DPoP proof for exchange: %v", err)},
		}
	}

	body, err := json.Marshal(map[string]string{"api_key": h.apiKey})
	if err != nil {
		return "", &AuthenticationError{
			TrustplaneError: TrustplaneError{Message: fmt.Sprintf("trustplane: failed to marshal exchange request: %v", err)},
		}
	}

	req, err := http.NewRequestWithContext(ctx, "POST", h.exchangeURL, bytes.NewReader(body))
	if err != nil {
		return "", &AuthenticationError{
			TrustplaneError: TrustplaneError{Message: fmt.Sprintf("trustplane: failed to create exchange request: %v", err)},
		}
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("DPoP", proof)
	req.Header.Set("User-Agent", userAgent)

	resp, err := h.client.Do(req)
	if err != nil {
		return "", &AuthenticationError{
			TrustplaneError: TrustplaneError{Message: fmt.Sprintf("trustplane: API key exchange request failed: %v", err)},
		}
	}
	defer resp.Body.Close()

	respBody, err := io.ReadAll(resp.Body)
	if err != nil {
		return "", &AuthenticationError{
			TrustplaneError: TrustplaneError{Message: fmt.Sprintf("trustplane: failed to read exchange response: %v", err)},
		}
	}

	if resp.StatusCode != http.StatusOK {
		return "", &AuthenticationError{
			TrustplaneError: TrustplaneError{
				Code:    resp.StatusCode,
				Message: fmt.Sprintf("trustplane: API key exchange failed with status %d", resp.StatusCode),
			},
		}
	}

	var exResp exchangeResponse
	if err := json.Unmarshal(respBody, &exResp); err != nil || exResp.AccessToken == "" {
		return "", &AuthenticationError{
			TrustplaneError: TrustplaneError{Message: "trustplane: invalid API key exchange response: missing access_token"},
		}
	}

	expiresIn := exResp.ExpiresIn
	if expiresIn <= 0 {
		expiresIn = 3600
	}
	h.accessToken = exResp.AccessToken
	h.tokenExpiry = time.Now().Add(time.Duration(expiresIn-30) * time.Second)
	return h.accessToken, nil
}

// request holds all parameters for an HTTP request to the TrustPlane API.
type request struct {
	method string
	path   string
	body   any
	query  map[string]string
}

// do executes the request with retries and circuit breaker protection.
// It obtains an access token via the API key exchange flow, auto-attaches
// DPoP proofs with ath, and sets Authorization: DPoP <token>.
func (h *httpClient) do(ctx context.Context, r *request, result any) error {
	url := h.baseURL + r.path

	var bodyReader io.Reader
	var bodyBytes []byte
	if r.body != nil {
		var err error
		bodyBytes, err = json.Marshal(r.body)
		if err != nil {
			return &ValidationError{
				TrustplaneError: TrustplaneError{Message: fmt.Sprintf("failed to marshal request body: %v", err)},
			}
		}
	}

	var lastErr error
	tokenRefreshed := false
	for attempt := 0; attempt <= maxRetries; attempt++ {
		if !h.cb.allow() {
			return &NetworkError{
				TrustplaneError: TrustplaneError{Message: "circuit breaker open: too many recent failures"},
			}
		}

		// Obtain (or reuse cached) access token.
		token, err := h.ensureAccessToken(ctx)
		if err != nil {
			return err
		}

		if bodyBytes != nil {
			bodyReader = bytes.NewReader(bodyBytes)
		}

		req, err := http.NewRequestWithContext(ctx, r.method, url, bodyReader)
		if err != nil {
			return &NetworkError{
				TrustplaneError: TrustplaneError{Message: "failed to create request"},
				Cause:           err,
			}
		}

		// Standard headers.
		req.Header.Set("User-Agent", userAgent)
		req.Header.Set("Accept", "application/json")
		req.Header.Set("Authorization", "DPoP "+token)
		req.Header.Set("X-Org-ID", h.orgID)
		if bodyBytes != nil {
			req.Header.Set("Content-Type", "application/json")
		}

		// Query parameters.
		if len(r.query) > 0 {
			q := req.URL.Query()
			for k, v := range r.query {
				q.Set(k, v)
			}
			req.URL.RawQuery = q.Encode()
		}

		// DPoP proof generation (with ath bound to the access token).
		if h.dpop != nil {
			proof, err := h.dpop.GenerateProof(r.method, req.URL.String(), token)
			if err != nil {
				return &NetworkError{
					TrustplaneError: TrustplaneError{Message: "failed to generate DPoP proof"},
					Cause:           err,
				}
			}
			req.Header.Set("DPoP", proof)
		}

		resp, err := h.client.Do(req)
		if err != nil {
			h.cb.recordFailure()
			lastErr = &NetworkError{
				TrustplaneError: TrustplaneError{Message: "request failed"},
				Cause:           err,
			}
			if attempt < maxRetries {
				if sleepErr := sleepWithContext(ctx, retryDelay(attempt)); sleepErr != nil {
					return lastErr
				}
				continue
			}
			return lastErr
		}

		respBody, err := io.ReadAll(resp.Body)
		resp.Body.Close()
		if err != nil {
			h.cb.recordFailure()
			lastErr = &NetworkError{
				TrustplaneError: TrustplaneError{Message: "failed to read response body"},
				Cause:           err,
			}
			if attempt < maxRetries {
				if sleepErr := sleepWithContext(ctx, retryDelay(attempt)); sleepErr != nil {
					return lastErr
				}
				continue
			}
			return lastErr
		}

		// 401 Unauthorized: clear the cached token and retry once.
		if resp.StatusCode == http.StatusUnauthorized && !tokenRefreshed && attempt < maxRetries {
			h.tokenMu.Lock()
			h.accessToken = ""
			h.tokenMu.Unlock()
			tokenRefreshed = true
			continue
		}

		// Check for 202 approval_required before treating as success.
		if resp.StatusCode == http.StatusAccepted {
			var probe struct {
				Type string `json:"type"`
			}
			if err := json.Unmarshal(respBody, &probe); err == nil && probe.Type == "approval_required" {
				h.cb.recordSuccess()
				return errorFromResponse(resp, respBody)
			}
		}

		// Successful response.
		if resp.StatusCode >= 200 && resp.StatusCode < 300 {
			h.cb.recordSuccess()
			if result != nil && len(respBody) > 0 {
				if err := json.Unmarshal(respBody, result); err != nil {
					return &TrustplaneError{
						Code:    resp.StatusCode,
						Message: fmt.Sprintf("failed to decode response: %v", err),
					}
				}
			}
			return nil
		}

		// Retryable status codes: 429 (rate limit) and 503 (service unavailable).
		if (resp.StatusCode == http.StatusTooManyRequests || resp.StatusCode == http.StatusServiceUnavailable) && attempt < maxRetries {
			h.cb.recordFailure()
			lastErr = errorFromResponse(resp, respBody)

			delay := retryDelay(attempt)
			// Honour Retry-After header from 429 responses.
			if rlErr, ok := lastErr.(*RateLimitError); ok && rlErr.RetryAfter > 0 {
				delay = rlErr.RetryAfter
			}
			if sleepErr := sleepWithContext(ctx, delay); sleepErr != nil {
				return lastErr
			}
			continue
		}

		// Non-retryable error.
		if resp.StatusCode >= 500 {
			h.cb.recordFailure()
		}
		return errorFromResponse(resp, respBody)
	}

	if lastErr != nil {
		return lastErr
	}
	return &NetworkError{
		TrustplaneError: TrustplaneError{Message: "max retries exceeded"},
	}
}

// retryDelay calculates exponential backoff with jitter capped at maxRetryDelay.
func retryDelay(attempt int) time.Duration {
	delay := time.Duration(float64(baseRetryDelay) * math.Pow(2, float64(attempt)))
	if delay > maxRetryDelay {
		delay = maxRetryDelay
	}
	return delay
}

// sleepWithContext pauses for the given duration, returning early if the
// context is cancelled.
func sleepWithContext(ctx context.Context, d time.Duration) error {
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-t.C:
		return nil
	}
}
