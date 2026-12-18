package ride

import (
	"slices"
	"testing"

	"railway-map-backend/internal/model"
)

type memoryRepository struct {
	events  []Event
	payment *Payment
	saved   []History
}

func (m *memoryRepository) ListRideEvents(string) ([]Event, error)           { return m.events, nil }
func (m *memoryRepository) RidePlayerName(string) string                     { return "Steve" }
func (m *memoryRepository) LoadRidePayment(string, string) (*Payment, error) { return m.payment, nil }
func (m *memoryRepository) InsertRideHistory(h History) error {
	m.saved = append(m.saved, h)
	return nil
}

type trackLength struct{ complete bool }

func (g trackLength) RouteGeometry(_, _, _ []string) (*model.RouteGeometry, float64, bool) {
	return &model.RouteGeometry{World: "w"}, 2000, g.complete
}

func TestExpressReplayAfterPayment(t *testing.T) {
	repo := &memoryRepository{}
	for i, id := range []string{"A", "A", "B", "A"} {
		repo.events = append(repo.events, Event{NodeID: id, Players: []string{"u"}, Express: true, ArrivedAt: int64(i + 1)})
	}
	svc := New(repo, trackLength{true})
	if err := svc.FinalizeRide("train"); err != nil || len(repo.saved) != 0 {
		t.Fatalf("missing payment: %v, %v", err, repo.saved)
	}
	repo.payment = &Payment{StartStation: "A", EndStation: "A", RouteNodeIDs: []string{"A", "B", "A"}, Distance: 3, PaidFare: 5}
	if err := svc.FinalizeRide("train"); err != nil || len(repo.saved) != 1 {
		t.Fatalf("replay: %v, %v", err, repo.saved)
	}
	h := repo.saved[0]
	if h.StartedAt != 1 || h.EndedAt != 4 || h.Distance != 3 || h.PaidFare != 5 || h.Geometry == nil {
		t.Fatalf("wrong interval or fare: %+v", h)
	}
}

func TestCommonIncompleteGeometry(t *testing.T) {
	repo := &memoryRepository{}
	for _, id := range []string{"A", "A", "B"} {
		repo.events = append(repo.events, Event{NodeID: id, StationName: id, Players: []string{"u"}})
	}
	if err := New(repo, trackLength{false}).FinalizeRide("train"); err != nil || len(repo.saved) != 1 {
		t.Fatalf("%v, %v", err, repo.saved)
	}
	h := repo.saved[0]
	if h.Distance != 0 || h.Geometry == nil || !slices.Equal(h.NodeIDs, []string{"A", "B"}) {
		t.Fatalf("unexpected history: %+v", h)
	}
}
