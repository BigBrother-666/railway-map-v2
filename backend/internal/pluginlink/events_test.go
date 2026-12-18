package pluginlink

import (
	"log/slog"
	"testing"
)

type recordedRides []string

func (r *recordedRides) FinalizeRide(id string) error { *r = append(*r, id); return nil }

func TestReplayedTrainFinalizedOnce(t *testing.T) {
	var rides recordedRides
	server := NewServer(Options{RideFinalizer: &rides, Logger: slog.Default()})
	server.replayTrains = map[string]struct{}{"train": {}}
	server.finalizeReplayed()
	server.finalizeReplayed()
	if len(rides) != 1 || rides[0] != "train" {
		t.Fatalf("unexpected finalizations: %v", rides)
	}
}
