// Package ride 根据乘车事件和支付记录结算乘车历史。
package ride

import (
	"slices"

	"railway-map-backend/internal/model"
)

type Repository interface {
	ListRideEvents(trainID string) ([]Event, error)
	RidePlayerName(uuid string) string
	LoadRidePayment(playerUUID, trainID string) (*Payment, error)
	InsertRideHistory(History) error
}

type GeometryProvider interface {
	RouteGeometry(nodeIDs, segmentLineIDs, lineIDs []string) (*model.RouteGeometry, float64, bool)
}

type Service struct {
	repo     Repository
	geometry GeometryProvider
}

func New(repo Repository, geometry GeometryProvider) *Service {
	return &Service{repo: repo, geometry: geometry}
}

// FinalizeRide builds ride history for every player that appeared aboard the
// given train, from its recorded ride_events. Called when the train is removed
// (realtime.removed) or swept for timeout; idempotent via ride_history's unique key.
func (s *Service) FinalizeRide(trainID string) error {
	if trainID == "" {
		return nil
	}
	events, err := s.repo.ListRideEvents(trainID)
	if err != nil {
		return err
	}
	present := map[string]struct{}{}
	for _, ev := range events {
		for _, u := range ev.Players {
			present[u] = struct{}{}
		}
	}
	for uuid := range present {
		if err := s.finalizeRidePlayer(uuid, trainID, events); err != nil {
			return err
		}
	}
	return nil
}

// playerNodeStop is one node at which a player was present, in ride order.
type playerNodeStop struct {
	nodeID      string
	stationName string
	lineID      string
	arrivedAt   int64
}

// finalizeRidePlayer builds and stores one player's ride history from the train's events.
func (s *Service) finalizeRidePlayer(playerUUID, trainID string, events []Event) error {
	var stops []playerNodeStop
	express := false
	trainType := ""
	for _, ev := range events {
		if !slices.Contains(ev.Players, playerUUID) {
			continue
		}
		express = ev.Express
		trainType = ev.TrainType
		// 去重连续相同节点
		if len(stops) > 0 && stops[len(stops)-1].nodeID == ev.NodeID {
			continue
		}
		stops = append(stops, playerNodeStop{nodeID: ev.NodeID, stationName: ev.StationName, lineID: ev.LineID, arrivedAt: ev.ArrivedAt})
	}
	if len(stops) == 0 {
		return nil
	}
	name := s.repo.RidePlayerName(playerUUID)
	if express {
		return s.finalizeExpress(playerUUID, name, trainID, trainType, stops)
	}
	return s.finalizeCommon(playerUUID, name, trainID, trainType, stops)
}

// 保存当次线路快照。仅在轨道长度完整且没有支付距离时推算里程。
func (s *Service) save(h History) error {
	if len(h.NodeIDs) < 2 || h.StartStation == "" || h.EndStation == "" {
		return nil
	}
	if s.geometry != nil {
		geom, meters, complete := s.geometry.RouteGeometry(h.NodeIDs, h.SegmentLineIDs, h.LineIDs)
		h.Geometry = geom
		if h.Distance <= 0 && complete {
			h.Distance = meters / 1000
		}
	}
	return s.repo.InsertRideHistory(h)
}
