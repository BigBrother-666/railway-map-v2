package realtime

import (
	"encoding/json"
	"testing"

	"railway-map-backend/internal/model"
)

type broadcastFunc func(string, any)

func (f broadcastFunc) Broadcast(kind string, data any) { f(kind, data) }

func TestUpdateNormalizesPassengersAndPreservesExtensions(t *testing.T) {
	for _, tt := range []struct {
		name       string
		payload    string
		wantPlayer model.Player
	}{
		{"current", `{"trainId":"t1","passengers":[{"uuid":"12345678-1234-4321-abcd-123456789abc","name":"Steve"}],"trainName":"Local","routeLineIds":["L1"]}`, model.Player{UUID: "12345678-1234-4321-abcd-123456789abc", Name: "Steve"}},
		{"legacy", `{"trainId":"t1","passengers":["Steve"],"trainName":"Local","routeLineIds":["L1"]}`, model.Player{Name: "Steve"}},
		{"empty", `{"trainId":"t1","passengers":[],"trainName":"Local","routeLineIds":["L1"]}`, model.Player{}},
		{"omitted", `{"trainId":"t1","trainName":"Local","routeLineIds":["L1"]}`, model.Player{}},
	} {
		t.Run(tt.name, func(t *testing.T) {
			var broadcast []json.RawMessage
			a := NewAggregator(nil, broadcastFunc(func(kind string, payload any) {
				if kind != model.WSUpdate {
					t.Fatalf("unexpected frame %q", kind)
				}
				if err := json.Unmarshal(payload.(json.RawMessage), &broadcast); err != nil {
					t.Fatal(err)
				}
			}))
			a.Update([]json.RawMessage{json.RawMessage(tt.payload)})
			snapshot := a.Snapshot()
			if len(snapshot) != 1 || len(broadcast) != 1 || string(snapshot[0]) != string(broadcast[0]) {
				t.Fatalf("snapshot %s differs from update %s", snapshot, broadcast)
			}
			var got struct {
				model.Train
				TrainName    string   `json:"trainName"`
				RouteLineIDs []string `json:"routeLineIds"`
			}
			if err := json.Unmarshal(snapshot[0], &got); err != nil {
				t.Fatal(err)
			}
			if got.TrainID != "t1" || got.TrainName != "Local" || len(got.RouteLineIDs) != 1 || got.RouteLineIDs[0] != "L1" {
				t.Fatalf("lost train data: %+v", got)
			}
			if tt.wantPlayer.Name == "" {
				if got.Passengers == nil || len(got.Passengers) != 0 {
					t.Fatalf("want an empty array, got %#v", got.Passengers)
				}
			} else if len(got.Passengers) != 1 || got.Passengers[0] != tt.wantPlayer {
				t.Fatalf("unexpected passengers: %+v", got.Passengers)
			}
		})
	}
}
