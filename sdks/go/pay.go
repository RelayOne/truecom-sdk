package trustplane

import (
	"context"
	"fmt"
)

// PaymentClient provides payment intent, authorization, and settlement
// operations. It combines the Authorization Engine and Settlement Engine
// into a single convenient surface.
type PaymentClient struct {
	http *httpClient
}

// Pay is the high-level payment method: it creates a payment intent,
// authorizes it through the 4-layer stack, and initiates settlement
// in a single call. This is the recommended way for agents to make
// payments.
//
// If HITL escalation is needed, Pay returns an *ApprovalRequiredError
// containing the ApprovalID; the caller should wait for approval and
// then call GetSettlement to check status.
func (c *PaymentClient) Pay(ctx context.Context, intent *PaymentIntent) (*SettlementResult, error) {
	if intent == nil {
		return nil, fmt.Errorf("trustplane: PaymentIntent must not be nil")
	}
	if err := validatePaymentIntent(intent); err != nil {
		return nil, err
	}

	var result SettlementResult
	err := c.http.do(ctx, &request{
		method: "POST",
		path:   "/v1/payments/intents",
		body:   intent,
	}, &result)
	if err != nil {
		return nil, err
	}
	return &result, nil
}

// CreateIntent creates a payment intent without initiating authorization
// or settlement. Useful when the caller wants to inspect the intent
// before proceeding.
func (c *PaymentClient) CreateIntent(ctx context.Context, intent *PaymentIntent) (*PaymentIntent, error) {
	if intent == nil {
		return nil, fmt.Errorf("trustplane: PaymentIntent must not be nil")
	}
	if err := validatePaymentIntent(intent); err != nil {
		return nil, err
	}

	var created PaymentIntent
	err := c.http.do(ctx, &request{
		method: "POST",
		path:   "/v1/payments/intents",
		body:   intent,
	}, &created)
	if err != nil {
		return nil, err
	}
	return &created, nil
}

// GetIntent retrieves a payment intent by ID.
func (c *PaymentClient) GetIntent(ctx context.Context, intentID string) (*PaymentIntent, error) {
	if intentID == "" {
		return nil, fmt.Errorf("trustplane: intentID must not be empty")
	}

	var intent PaymentIntent
	err := c.http.do(ctx, &request{
		method: "GET",
		path:   "/v1/payments/intents/" + intentID,
	}, &intent)
	if err != nil {
		return nil, err
	}
	return &intent, nil
}

// Authorize runs the payment intent through the 4-layer authorization
// stack without initiating settlement.
func (c *PaymentClient) Authorize(ctx context.Context, intentID string) (*AuthorizationResult, error) {
	if intentID == "" {
		return nil, fmt.Errorf("trustplane: intentID must not be empty")
	}

	var result AuthorizationResult
	err := c.http.do(ctx, &request{
		method: "POST",
		path:   "/v1/payments/intents/" + intentID + "/authorize",
	}, &result)
	if err != nil {
		return nil, err
	}
	return &result, nil
}

// Settle initiates settlement for an already-authorized payment intent.
func (c *PaymentClient) Settle(ctx context.Context, intentID string) (*SettlementResult, error) {
	if intentID == "" {
		return nil, fmt.Errorf("trustplane: intentID must not be empty")
	}

	var result SettlementResult
	err := c.http.do(ctx, &request{
		method: "POST",
		path:   "/v1/payments/intents/" + intentID + "/settle",
	}, &result)
	if err != nil {
		return nil, err
	}
	return &result, nil
}

// GetSettlement retrieves the settlement result for a transaction.
func (c *PaymentClient) GetSettlement(ctx context.Context, transactionID string) (*SettlementResult, error) {
	if transactionID == "" {
		return nil, fmt.Errorf("trustplane: transactionID must not be empty")
	}

	var result SettlementResult
	err := c.http.do(ctx, &request{
		method: "GET",
		path:   "/v1/payments/settlements/" + transactionID,
	}, &result)
	if err != nil {
		return nil, err
	}
	return &result, nil
}

// ListIntents returns a paginated list of payment intents.
func (c *PaymentClient) ListIntents(ctx context.Context, params *ListParams) (*PaginatedList[PaymentIntent], error) {
	query := make(map[string]string)
	if params != nil {
		if params.Limit > 0 {
			query["limit"] = fmt.Sprintf("%d", params.Limit)
		}
		if params.Cursor != "" {
			query["cursor"] = params.Cursor
		}
	}

	var list PaginatedList[PaymentIntent]
	err := c.http.do(ctx, &request{
		method: "GET",
		path:   "/v1/payments/intents",
		query:  query,
	}, &list)
	if err != nil {
		return nil, err
	}
	return &list, nil
}

// CancelIntent cancels a payment intent that has not yet been settled.
func (c *PaymentClient) CancelIntent(ctx context.Context, intentID string) error {
	if intentID == "" {
		return fmt.Errorf("trustplane: intentID must not be empty")
	}

	return c.http.do(ctx, &request{
		method: "POST",
		path:   "/v1/payments/intents/" + intentID + "/cancel",
	}, nil)
}

// validatePaymentIntent performs client-side validation of a payment intent.
func validatePaymentIntent(intent *PaymentIntent) error {
	if intent.Amount == "" {
		return &ValidationError{
			TrustplaneError: TrustplaneError{Message: "amount is required"},
			Errors:          []FieldError{{Field: "amount", Message: "must not be empty"}},
		}
	}
	if intent.Currency == "" {
		return &ValidationError{
			TrustplaneError: TrustplaneError{Message: "currency is required"},
			Errors:          []FieldError{{Field: "currency", Message: "must not be empty"}},
		}
	}
	if len(intent.Currency) != 3 {
		return &ValidationError{
			TrustplaneError: TrustplaneError{Message: "currency must be a 3-letter ISO 4217 code"},
			Errors:          []FieldError{{Field: "currency", Message: "must be 3 characters"}},
		}
	}
	if intent.Recipient == "" {
		return &ValidationError{
			TrustplaneError: TrustplaneError{Message: "recipient is required"},
			Errors:          []FieldError{{Field: "recipient", Message: "must not be empty"}},
		}
	}
	return nil
}
