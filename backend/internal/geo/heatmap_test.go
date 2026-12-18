package geo

import (
	"errors"
	"fmt"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"railway-map-backend/internal/ride"
	"railway-map-backend/internal/store"
)

func heatEdge(world, line, from, to, points string) string {
	return fmt.Sprintf(`{"properties":{"world":%q,"lineId":%q,"from":%q,"to":%q},"geometry":{"type":"LineString","coordinates":%s}}`, world, line, from, to, points)
}

func TestHeatmapPhysicalTracks(t *testing.T) {
	straight := "[[0,0],[2,0]]"
	edges := []string{
		heatEdge("w", "L", "A", "B", straight), heatEdge("w", "R", "A", "B", "[[0,0],[1,0],[1,0],[2,0]]"),
		heatEdge("w", "L", "B", "A", "[[2,0],[0,0]]"), heatEdge("w", "L", "B", "C", straight),
		heatEdge("w", "P", "B", "C", "[[0,0],[1,1],[2,0]]"), heatEdge("other", "Q", "B", "C", straight),
	}
	n, err := newHeatNetwork([]byte(`{"features":[` + strings.Join(edges, ",") + `]}`))
	if err != nil {
		t.Fatal(err)
	}
	n.visit([]string{"A", "A", "B", "A"}, nil, nil)
	n.visit([]string{"A", "B", "C"}, nil, nil) // B-C ambiguous
	n.visit([]string{"B", "C", "D"}, nil, []string{"P", "L"})
	n.visit([]string{"B", "C"}, []string{"Q"}, nil)
	n.visit([]string{"B", "C"}, nil, []string{"deleted"})
	if n.mapped != 5 || n.ambiguous != 1 || n.missing != 2 || n.tracks[0].count != 3 || len(n.tracks[0].features) != 3 {
		t.Fatalf("unexpected counts: %+v", n)
	}
	if n.tracks[2].count != 1 || n.tracks[3].count != 1 {
		t.Fatal("wrong parallel track or world")
	}
}

func TestHeatmapWindowAndReplay(t *testing.T) {
	s, err := store.Open("sqlite", "", filepath.Join(t.TempDir(), "heat.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	c := NewCache(s)
	ctx := t.Context()
	now := time.UnixMilli(10 * 86400000)
	if _, err := c.Heatmap(ctx, "w", 0, now); !errors.Is(err, ErrHeatmapNotReady) {
		t.Fatal(err)
	}
	c.SetGeojson([]byte(`{"features":[` + heatEdge("w", "L", "A", "B", "[[0,0],[2,0]]") + `]}`))
	if _, err := c.Heatmap(ctx, "missing", 0, now); !errors.Is(err, ErrHeatmapWorld) {
		t.Fatal(err)
	}
	start := now.Add(-24 * time.Hour).UnixMilli()
	save := func(at int64) {
		t.Helper()
		h := ride.History{PlayerUUID: "rider", TrainID: "T", StartedAt: at - 1, EndedAt: at, NodeIDs: []string{"A", "B"}}
		if err := s.InsertRideHistory(h); err != nil {
			t.Fatal(err)
		}
	}
	save(start - 1)
	save(start)
	save(start)
	save(now.UnixMilli())
	check := func(days int, when time.Time, want int) {
		t.Helper()
		h, err := c.Heatmap(ctx, "w", days, when)
		if err != nil || h.Rides != want || h.Max != want || len(h.Segments) != 1 {
			t.Fatalf("days=%d: %+v, %v", days, h, err)
		}
	}
	check(1, now, 1)
	check(0, now, 2)
	save(start + 1)
	check(0, now, 2)
	check(0, now.Add(5*time.Minute), 4)
}
