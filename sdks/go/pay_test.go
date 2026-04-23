package trustplane

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

// payExchangeHandler wraps a pay-test handler with exchange endpoint support.
func payExchangeHandler(inner http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/v1/auth/apikey-exchange" {
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(map[string]interface{}{
				"access_token": "test-access-token",
				"expires_in":   3600,
			})
			return
		}
		inner(w, r)
	}
}

func TestPay_Success(t *testing.T) {
	srv := httptest.NewServer(payExchangeHandler(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "POST" {
			t.Errorf("expected POST, got %s", r.Method)
		}
		if r.URL.Path != "/v1/payments/intents" {
			t.Errorf("expected path /v1/payments/intents, got %s", r.URL.Path)
		}

		// Verify request body.
		var intent PaymentIntent
		if err := json.NewDecoder(r.Body).Decode(&intent); err != nil {
			t.Errorf("failed to decode body: %v", err)
		}
		if intent.Amount != "25.00" {
			t.Errorf("expected amount 25.00, got %s", intent.Amount)
		}
		if intent.Currency != "USD" {
			t.Errorf("expected currency USD, got %s", intent.Currency)
		}
		if intent.Recipient != "agent_vendor_123" {
			t.Errorf("expected recipient agent_vendor_123, got %s", intent.Recipient)
		}

		now := time.Now()
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(SettlementResult{
			TransactionID: "txn_abc123",
			Status:        "settled",
			Rail:          "stripe",
			Amount:        "25.00",
			Currency:      "USD",
			SettledAt:     &now,
		})
	}))
	defer srv.Close()

	c, err := NewClient("tp_key_test", "org_test", WithBaseURL(srv.URL))
	if err != nil {
		t.Fatalf("NewClient: %v", err)
	}

	result, err := c.Pay.Pay(context.Background(), &PaymentIntent{
		Amount:      "25.00",
		Currency:    "USD",
		Recipient:   "agent_vendor_123",
		Description: "API access fee",
	})
	if err != nil {
		t.Fatalf("Pay: %v", err)
	}

	if result.TransactionID != "txn_abc123" {
		t.Errorf("expected txn_abc123, got %s", result.TransactionID)
	}
	if result.Status != "settled" {
		t.Errorf("expected settled, got %s", result.Status)
	}
	if result.Rail != "stripe" {
		t.Errorf("expected stripe, got %s", result.Rail)
	}
}

func TestPay_NilIntent(t *testing.T) {
	c, _ := NewClient("tp_key_test", "org_test")
	_, err := c.Pay.Pay(context.Background(), nil)
	if err == nil {
		t.Fatal("expected error for nil intent")
	}
}

func TestPay_MissingAmount(t *testing.T) {
	c, _ := NewClient("tp_key_test", "org_test")
	_, err := c.Pay.Pay(context.Background(), &PaymentIntent{
		Currency:  "USD",
		Recipient: "agent_123",
	})
	if err == nil {
		t.Fatal("expected validation error for missing amount")
	}
	if _, ok := err.(*ValidationError); !ok {
		t.Errorf("expected *ValidationError, got %T", err)
	}
}

func TestPay_MissingCurrency(t *testing.T) {
	c, _ := NewClient("tp_key_test", "org_test")
	_, err := c.Pay.Pay(context.Background(), &PaymentIntent{
		Amount:    "10.00",
		Recipient: "agent_123",
	})
	if err == nil {
		t.Fatal("expected validation error for missing currency")
	}
}

func TestPay_InvalidCurrencyLength(t *testing.T) {
	c, _ := NewClient("tp_key_test", "org_test")
	_, err := c.Pay.Pay(context.Background(), &PaymentIntent{
		Amount:    "10.00",
		Currency:  "US",
		Recipient: "agent_123",
	})
	if err == nil {
		t.Fatal("expected validation error for invalid currency length")
	}
}

func TestPay_MissingRecipient(t *testing.T) {
	c, _ := NewClient("tp_key_test", "org_test")
	_, err := c.Pay.Pay(context.Background(), &PaymentIntent{
		Amount:   "10.00",
		Currency: "USD",
	})
	if err == nil {
		t.Fatal("expected validation error for missing recipient")
	}
}

func TestPay_ApprovalRequired(t *testing.T) {
	srv := httptest.NewServer(payExchangeHandler(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusAccepted)
		json.NewEncoder(w).Encode(map[string]any{
			"type":        "approval_required",
			"message":     "High-value transaction requires approval",
			"approval_id": "appr_xyz",
		})
	}))
	defer srv.Close()

	c, _ := NewClient("tp_key_test", "org_test", WithBaseURL(srv.URL))
	_, err := c.Pay.Pay(context.Background(), &PaymentIntent{
		Amount:    "50000.00",
		Currency:  "USD",
		Recipient: "agent_big_vendor",
	})
	if err == nil {
		t.Fatal("expected ApprovalRequiredError")
	}

	approvalErr, ok := err.(*ApprovalRequiredError)
	if !ok {
		t.Fatalf("expected *ApprovalRequiredError, got %T: %v", err, err)
	}
	if approvalErr.ApprovalID != "appr_xyz" {
		t.Errorf("expected approval_id appr_xyz, got %s", approvalErr.ApprovalID)
	}
}

func TestPay_PolicyDenied(t *testing.T) {
	srv := httptest.NewServer(payExchangeHandler(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusForbidden)
		json.NewEncoder(w).Encode(map[string]any{
			"type":           "policy_denied",
			"error":          "Transaction exceeds daily limit",
			"denial_reasons": []string{"daily_limit_exceeded", "velocity_check_failed"},
		})
	}))
	defer srv.Close()

	c, _ := NewClient("tp_key_test", "org_test", WithBaseURL(srv.URL))
	_, err := c.Pay.Pay(context.Background(), &PaymentIntent{
		Amount:    "1000.00",
		Currency:  "USD",
		Recipient: "agent_vendor",
	})
	if err == nil {
		t.Fatal("expected PolicyDeniedError")
	}

	policyErr, ok := err.(*PolicyDeniedError)
	if !ok {
		t.Fatalf("expected *PolicyDeniedError, got %T: %v", err, err)
	}
	if len(policyErr.DenialReasons) != 2 {
		t.Errorf("expected 2 denial reasons, got %d", len(policyErr.DenialReasons))
	}
}

func TestPay_CreateAndAuthorize(t *testing.T) {
	step := 0
	srv := httptest.NewServer(payExchangeHandler(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch {
		case r.Method == "POST" && r.URL.Path == "/v1/payments/intents":
			json.NewEncoder(w).Encode(PaymentIntent{
				ID:        "intent_001",
				Amount:    "10.00",
				Currency:  "USD",
				Recipient: "agent_v",
			})
			step++
		case r.Method == "POST" && r.URL.Path == "/v1/payments/intents/intent_001/authorize":
			json.NewEncoder(w).Encode(AuthorizationResult{
				Allowed:       true,
				IntentID:      "intent_001",
				TransactionID: "txn_001",
			})
			step++
		default:
			w.WriteHeader(404)
		}
	}))
	defer srv.Close()

	c, _ := NewClient("tp_key_test", "org_test", WithBaseURL(srv.URL))

	// Step 1: Create intent.
	intent, err := c.Pay.CreateIntent(context.Background(), &PaymentIntent{
		Amount:    "10.00",
		Currency:  "USD",
		Recipient: "agent_v",
	})
	if err != nil {
		t.Fatalf("CreateIntent: %v", err)
	}
	if intent.ID != "intent_001" {
		t.Errorf("expected intent_001, got %s", intent.ID)
	}

	// Step 2: Authorize.
	auth, err := c.Pay.Authorize(context.Background(), intent.ID)
	if err != nil {
		t.Fatalf("Authorize: %v", err)
	}
	if !auth.Allowed {
		t.Error("expected authorization to be allowed")
	}
	if auth.TransactionID != "txn_001" {
		t.Errorf("expected txn_001, got %s", auth.TransactionID)
	}

	if step != 2 {
		t.Errorf("expected 2 API calls, got %d", step)
	}
}

func TestPay_IdempotencyKey(t *testing.T) {
	var receivedKey string
	srv := httptest.NewServer(payExchangeHandler(func(w http.ResponseWriter, r *http.Request) {
		var intent PaymentIntent
		json.NewDecoder(r.Body).Decode(&intent)
		receivedKey = intent.IdempotencyKey
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(SettlementResult{
			TransactionID: "txn_idem",
			Status:        "settled",
			Amount:        "5.00",
			Currency:      "USD",
		})
	}))
	defer srv.Close()

	c, _ := NewClient("tp_key_test", "org_test", WithBaseURL(srv.URL))
	_, err := c.Pay.Pay(context.Background(), &PaymentIntent{
		Amount:         "5.00",
		Currency:       "USD",
		Recipient:      "agent_v",
		IdempotencyKey: "idem_abc123",
	})
	if err != nil {
		t.Fatalf("Pay: %v", err)
	}
	if receivedKey != "idem_abc123" {
		t.Errorf("expected idempotency key idem_abc123, got %s", receivedKey)
	}
}

func TestPay_ListIntents(t *testing.T) {
	srv := httptest.NewServer(payExchangeHandler(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Query().Get("limit") != "5" {
			t.Errorf("expected limit=5, got %s", r.URL.Query().Get("limit"))
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(PaginatedList[PaymentIntent]{
			Data:    []PaymentIntent{{ID: "i1"}, {ID: "i2"}},
			HasMore: true,
			Cursor:  "cur_next",
			Total:   10,
		})
	}))
	defer srv.Close()

	c, _ := NewClient("tp_key_test", "org_test", WithBaseURL(srv.URL))
	list, err := c.Pay.ListIntents(context.Background(), &ListParams{Limit: 5})
	if err != nil {
		t.Fatalf("ListIntents: %v", err)
	}
	if len(list.Data) != 2 {
		t.Errorf("expected 2 items, got %d", len(list.Data))
	}
	if !list.HasMore {
		t.Error("expected HasMore=true")
	}
	if list.Cursor != "cur_next" {
		t.Errorf("expected cursor cur_next, got %s", list.Cursor)
	}
}
