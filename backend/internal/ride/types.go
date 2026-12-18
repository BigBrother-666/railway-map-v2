package ride

import "railway-map-backend/internal/model"

// Event is one recorded ride event replayed during finalize.
type Event struct {
	NodeID      string
	StationName string
	LineID      string
	TrainType   string
	Express     bool
	ArrivedAt   int64
	Players     []string
}

type Payment struct {
	TrainID      string
	PlayerUUID   string
	PlayerName   string
	TrainType    string
	Express      bool
	StartStation string
	EndStation   string
	Distance     float64
	PaidFare     float64
	RouteNodeIDs []string
	RouteLineIDs []string
	PaidAt       int64
}

// History is a finalized ride ready to be written to ride_history.
type History struct {
	PlayerUUID   string
	PlayerName   string
	TrainID      string
	TrainType    string
	Express      bool
	StartedAt    int64
	EndedAt      int64
	Distance     float64
	PaidFare     float64
	StartStation string
	EndStation   string
	NodeIDs      []string
	LineIDs      []string
	// SegmentLineIDs 是逐段 lineId（与 NodeIDs 相邻对一一对应）；无逐段信息时为 nil。
	SegmentLineIDs []string
	Geometry       *model.RouteGeometry
}
