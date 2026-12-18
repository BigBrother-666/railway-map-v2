package httpapi

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestProtectedHandlersRequireLogin(t *testing.T) {
	api := New(Options{})
	for name, handler := range map[string]http.HandlerFunc{
		"history": api.History.MyRideHistory, "me": api.Auth.Me, "purchase": api.Orders.Purchase, "query": api.Routes.RouteQuery,
	} {
		rec := httptest.NewRecorder()
		handler(rec, httptest.NewRequest(http.MethodGet, "/", nil))
		if rec.Code != http.StatusUnauthorized {
			t.Errorf("%s returned %d", name, rec.Code)
		}
	}
}

func TestPlayerLimits(t *testing.T) {
	h := PurchaseHandler{purchaseMinInterval: func() time.Duration { return time.Hour }}
	if !h.allowPurchase("a", false) || h.allowPurchase("a", false) || !h.allowPurchase("a", true) || !h.allowPurchase("b", false) {
		t.Fatal("purchase cooldown or continuation failed")
	}
	h.limits.nextSweep = time.Time{}
	if h.allowPurchase("a", false) {
		t.Fatal("sweep reset active cooldown")
	}
	r := RouteHandler{}
	for i := 0; i < 5; i++ {
		if r.allowQuery("a") != (i < 4) {
			t.Fatalf("wrong default burst at %d", i)
		}
	}
}

func TestQueryTrackerLateCleanup(t *testing.T) {
	var q queryTracker
	first, finishFirst := q.begin("a", context.Background())
	second, finishSecond := q.begin("a", context.Background())
	if first.Err() != context.Canceled {
		t.Fatal("first query still active")
	}
	finishSecond()
	third, finishThird := q.begin("a", context.Background())
	finishFirst()
	_, finishFourth := q.begin("a", context.Background())
	if third.Err() != context.Canceled || second.Err() != context.Canceled {
		t.Fatal("late cleanup lost track of current query")
	}
	finishThird()
	finishFourth()
	if len(q.active) != 0 {
		t.Fatal("query leaked")
	}
}
