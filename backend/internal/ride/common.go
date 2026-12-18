package ride

// finalizeCommon trims the leading/trailing non-station nodes so the ride starts
// and ends on a station node, then writes the resulting interval to history.
func (s *Service) finalizeCommon(playerUUID, playerName, trainID, trainType string, stops []playerNodeStop) error {
	start, end := 0, len(stops)-1
	for start <= end && stops[start].stationName == "" {
		start++
	}
	for end >= start && stops[end].stationName == "" {
		end--
	}
	if start >= end {
		return nil
	}
	trimmed := stops[start : end+1]
	startStation := trimmed[0].stationName
	endStation := trimmed[len(trimmed)-1].stationName
	// 需至少经过 2 个不同车站节点才算一段乘车；折返/环线（首尾同名站）合法。
	stationNodes := map[string]struct{}{}
	for _, st := range trimmed {
		if st.stationName != "" {
			stationNodes[st.nodeID] = struct{}{}
		}
	}
	if startStation == "" || endStation == "" || len(stationNodes) < 2 {
		return nil
	}
	nodeIDs := make([]string, len(trimmed))
	for i, st := range trimmed {
		nodeIDs[i] = st.nodeID
	}
	return s.save(History{
		PlayerUUID: playerUUID, PlayerName: playerName, TrainID: trainID, TrainType: trainType,
		Express: false, StartedAt: trimmed[0].arrivedAt, EndedAt: trimmed[len(trimmed)-1].arrivedAt,
		StartStation: startStation, EndStation: endStation, NodeIDs: nodeIDs,
		LineIDs: lineIDsBetween(trimmed, trimmed[0].arrivedAt, trimmed[len(trimmed)-1].arrivedAt),
	})
}
