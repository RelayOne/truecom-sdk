package trustplane

import (
	"context"
	"crypto/ed25519"
	"fmt"
	"net/http"
	"time"
)

// Client is the top-level TrustPlane API client. Construct one via NewClient
// and then use the service-specific sub-clients (Identity, Pay, etc.).
type Client struct {
	// Identity provides agent identity operations (identify, verify, revoke).
	Identity *IdentityClient
	// Pay provides payment intent and settlement operations.
	Pay *PaymentClient
	// Audit provides audit log querying and hash-chain verification.
	Audit *AuditClient
	// Registry provides discovery registry operations.
	Registry *RegistryClient
	// Reputation provides agent reputation score queries.
	Reputation *ReputationClient
	// Delegation provides delegation token management.
	Delegation *DelegationClient

	http       *httpClient
	signingKey ed25519.PrivateKey // optional; set via WithSigningKey
}

// Option configures a Client.
type Option func(*clientConfig)

type clientConfig struct {
	baseURL    string
	timeout    time.Duration
	httpClient *http.Client
	signingKey ed25519.PrivateKey
}

// WithBaseURL overrides the default TrustPlane API base URL.
func WithBaseURL(url string) Option {
	return func(c *clientConfig) {
		c.baseURL = url
	}
}

// WithTimeout sets the HTTP request timeout. Default is 30 seconds.
func WithTimeout(d time.Duration) Option {
	return func(c *clientConfig) {
		c.timeout = d
	}
}

// WithHTTPClient provides a custom *http.Client for all requests.
// When set, the timeout option is ignored (configure timeout on the
// provided client directly).
func WithHTTPClient(client *http.Client) Option {
	return func(c *clientConfig) {
		c.httpClient = client
	}
}

// WithSigningKey configures an Ed25519 private key used to sign control-plane
// hire requests. When set, every POST to a provider's Router-Core endpoint
// includes an X-TrustPlane-Signature header containing
// base64(Ed25519Sign(key, "<METHOD>.<path>.<timestamp_ms>.<sha256(body)>")),
// allowing the control plane to verify the caller's identity.
func WithSigningKey(key ed25519.PrivateKey) Option {
	return func(c *clientConfig) {
		c.signingKey = key
	}
}

// NewClient creates a new TrustPlane API client.
//
// apiKey is the API key for authentication. orgID is the organisation
// identifier. Both are required.
//
//	client, err := trustplane.NewClient("tp_key_...", "org_...",
//	    trustplane.WithBaseURL("https://api.staging.trustplane.com"),
//	    trustplane.WithTimeout(10*time.Second),
//	)
func NewClient(apiKey, orgID string, opts ...Option) (*Client, error) {
	if apiKey == "" {
		return nil, fmt.Errorf("trustplane: apiKey must not be empty")
	}
	if orgID == "" {
		return nil, fmt.Errorf("trustplane: orgID must not be empty")
	}

	cfg := &clientConfig{
		timeout: defaultTimeout,
	}
	for _, o := range opts {
		o(cfg)
	}

	dpop, err := newDPoPProver()
	if err != nil {
		return nil, fmt.Errorf("trustplane: failed to initialise DPoP: %w", err)
	}

	h := newHTTPClient(apiKey, orgID, cfg.baseURL, cfg.timeout, cfg.httpClient, dpop)

	c := &Client{http: h, signingKey: cfg.signingKey}
	c.Identity = &IdentityClient{http: h}
	c.Pay = &PaymentClient{http: h}
	c.Audit = &AuditClient{http: h}
	c.Registry = &RegistryClient{http: h}
	c.Reputation = &ReputationClient{http: h}
	c.Delegation = &DelegationClient{http: h}

	return c, nil
}

// Info returns service health and version information.
func (c *Client) Info(ctx context.Context) (*ServiceInfo, error) {
	var info ServiceInfo
	err := c.http.do(ctx, &request{method: "GET", path: "/v1/info"}, &info)
	if err != nil {
		return nil, err
	}
	return &info, nil
}
