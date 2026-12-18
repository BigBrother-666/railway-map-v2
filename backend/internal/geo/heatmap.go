package geo

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"slices"
	"sync"
	"time"
)

var ErrHeatmapNotReady = errors.New("heatmap not ready")
var ErrHeatmapWorld = errors.New("unknown heatmap world")

// Feature indexes refer to positions in this exact version of the public GeoJSON.
// Using positions also distinguishes parallel shapes whose plugin IDs collide.
type HeatSegment struct {
	Features []int `json:"features"`
	Count    int   `json:"count"`
}
type Heatmap struct {
	World      string        `json:"world"`
	GeoVersion string        `json:"geoVersion"`
	Days       int           `json:"days"`
	Start      int64         `json:"start"`
	End        int64         `json:"end"`
	Rides      int           `json:"rides"`
	Max        int           `json:"max"`
	Segments   []HeatSegment `json:"segments"`
}
type heatResults struct {
	sync.Mutex
	version string
	days    int
	end     int64
	worlds  map[string]*Heatmap
}

type heatTrack struct {
	world    string
	features []int
	count    int
}
type heatCandidate struct {
	line  string
	track *heatTrack
}
type heatNetwork struct {
	worlds                            map[string]*Heatmap
	edges                             map[[2]string][]heatCandidate
	tracks                            []*heatTrack
	rides, mapped, ambiguous, missing int
}

func newHeatNetwork(payload []byte) (*heatNetwork, error) {
	var fc struct {
		Features []rawFeature `json:"features"`
	}
	if err := json.Unmarshal(payload, &fc); err != nil {
		return nil, err
	}
	net := &heatNetwork{worlds: map[string]*Heatmap{}, edges: map[[2]string][]heatCandidate{}}
	type trackKey struct{ world, a, b, shape string }
	tracks := map[trackKey]*heatTrack{}
	for i, f := range fc.Features {
		p := f.Properties
		if p.World == "" {
			continue
		}
		if net.worlds[p.World] == nil {
			net.worlds[p.World] = &Heatmap{World: p.World, Segments: []HeatSegment{}}
		}
		if f.Geometry.Type != "LineString" || p.From == "" || p.To == "" || p.From == p.To {
			continue
		}
		var coords [][]float64
		if err := json.Unmarshal(f.Geometry.Coordinates, &coords); err != nil {
			return nil, err
		}
		points := make([][]float64, 0, len(coords))
		for _, coord := range coords {
			if len(coord) < 2 {
				return nil, errors.New("invalid heatmap coordinate")
			}
			point := coord[:2]
			if len(points) == 0 || !slices.Equal(points[len(points)-1], point) {
				points = append(points, point)
			}
		}
		if len(points) < 2 {
			continue
		}
		a, b := p.From, p.To
		if a > b {
			a, b = b, a
		}
		// Canonical orientation is geometric: some exports already store the reverse
		// direction's geometry in forward order.
		points = simplifyCollinear(points)
		shape, err := json.Marshal(points)
		if err != nil {
			return nil, err
		}
		slices.Reverse(points)
		reverse, err := json.Marshal(points)
		if err != nil {
			return nil, err
		}
		key := trackKey{p.World, a, b, min(string(shape), string(reverse))}
		track := tracks[key]
		if track == nil {
			track = &heatTrack{world: p.World}
			tracks[key] = track
			net.tracks = append(net.tracks, track)
		}
		track.features = append(track.features, i)
		pair := [2]string{p.From, p.To}
		cand := heatCandidate{p.LineID, track}
		if !slices.Contains(net.edges[pair], cand) {
			net.edges[pair] = append(net.edges[pair], cand)
		}
	}
	return net, nil
}

func (n *heatNetwork) visit(nodes, lines, hints []string) {
	n.rides++
	for i := 1; i < len(nodes); i++ {
		if nodes[i-1] == nodes[i] {
			continue
		}
		hint := ""
		if len(hints) == len(nodes)-1 {
			hint = hints[i-1]
		}
		var chosen *heatTrack
		ambiguous := false
		for _, c := range n.edges[[2]string{nodes[i-1], nodes[i]}] {
			if hint != "" && c.line != hint || hint == "" && len(lines) > 0 && !slices.Contains(lines, c.line) {
				continue
			}
			if chosen != nil && chosen != c.track {
				ambiguous = true
				break
			}
			chosen = c.track
		}
		switch {
		case ambiguous:
			n.ambiguous++
		case chosen == nil:
			n.missing++
		default:
			chosen.count++
			n.mapped++
		}
	}
}

func (c *Cache) Heatmap(ctx context.Context, world string, days int, now time.Time) (*Heatmap, error) {
	cache := &c.heat
	cache.Lock()
	defer cache.Unlock()
	payload, version := c.Geojson()
	if payload == nil || c.store == nil {
		return nil, ErrHeatmapNotReady
	}
	end := now.UnixMilli()
	if cache.worlds != nil && cache.version == version && cache.days == days && end >= cache.end && end-cache.end < 300000 {
		if result := cache.worlds[world]; result != nil {
			return result, nil
		}
		return nil, ErrHeatmapWorld
	}
	net, err := newHeatNetwork(payload)
	if err != nil {
		return nil, err
	}
	if net.worlds[world] == nil {
		return nil, ErrHeatmapWorld
	}
	start := int64(0)
	const dayMs = int64(24 * time.Hour / time.Millisecond)
	if days > 0 && int64(days) <= end/dayMs {
		start = end - int64(days)*dayMs
	}
	if err := c.store.WalkHeatmapRides(ctx, start, end, net.visit); err != nil {
		return nil, err
	}
	for _, m := range net.worlds {
		m.GeoVersion = version
		m.Days = days
		m.Start = start
		m.End = end
		m.Rides = net.rides
	}
	for _, t := range net.tracks {
		if t.count == 0 {
			continue
		}
		m := net.worlds[t.world]
		m.Segments = append(m.Segments, HeatSegment{Features: t.features, Count: t.count})
		m.Max = max(m.Max, t.count)
	}
	slog.Debug("heatmap aggregation", "rides", net.rides, "traversals", net.mapped+net.ambiguous+net.missing, "mapped", net.mapped, "ambiguous", net.ambiguous, "missing", net.missing)
	cache.worlds, cache.version, cache.end, cache.days = net.worlds, version, end, days
	return net.worlds[world], nil
}
