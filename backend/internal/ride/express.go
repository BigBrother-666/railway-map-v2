package ride

// finalizeExpress writes history only when the paid route (route_node_ids) appears
// as an ordered subsequence of the player's present nodes — every route node is
// matched, in order, though the player may pass through extra nodes in between or
// at the ends. Order (rather than plain set coverage) is required so loop routes
// whose first and last node are the same (e.g. A→…→A) only finalize once the player
// has actually completed the loop back to the terminal node.
func (s *Service) finalizeExpress(playerUUID, playerName, trainID, trainType string, stops []playerNodeStop) error {
	pay, err := s.repo.LoadRidePayment(playerUUID, trainID)
	if err != nil || pay == nil || len(pay.RouteNodeIDs) == 0 {
		return err
	}
	startedAt, endedAt, ok := matchRouteInterval(stops, pay.RouteNodeIDs)
	if !ok {
		return nil // 未按顺序走完购票路线（含环线未绕回终点），不记历史
	}
	if trainType == "" {
		trainType = pay.TrainType
	}
	return s.save(History{
		PlayerUUID: playerUUID, PlayerName: playerName, TrainID: trainID, TrainType: trainType,
		Express:   true,
		StartedAt: startedAt,
		EndedAt:   endedAt,
		Distance:  pay.Distance, PaidFare: pay.PaidFare,
		StartStation: pay.StartStation, EndStation: pay.EndStation, NodeIDs: pay.RouteNodeIDs,
		LineIDs:        lineIDsBetween(stops, startedAt, endedAt),
		SegmentLineIDs: segmentLineIDsOf(pay),
	})
}

// matchRouteInterval greedily matches route as an ordered subsequence of stops.
// On success it returns the arrival time of the first matched route node and of the
// last, so the recorded interval spans exactly the paid route (extra nodes before
// the first match or after the last are excluded). Greedy first-match is correct
// for subsequence existence; for a loop route the trailing terminal node matches a
// later occurrence than the leading one, giving a full-loop interval.
func matchRouteInterval(stops []playerNodeStop, route []string) (startedAt, endedAt int64, ok bool) {
	i := 0
	for _, st := range stops {
		if st.nodeID != route[i] {
			continue
		}
		if i == 0 {
			startedAt = st.arrivedAt
		}
		i++
		if i == len(route) {
			return startedAt, st.arrivedAt, true
		}
	}
	return 0, 0, false
}

// segmentLineIDsOf 返回付费路线的逐段 lineId；旧版插件未下发或长度对不上节点序列时返回 nil。
func segmentLineIDsOf(pay *Payment) []string {
	if len(pay.RouteLineIDs) == 0 || len(pay.RouteLineIDs) != len(pay.RouteNodeIDs)-1 {
		return nil
	}
	return pay.RouteLineIDs
}
