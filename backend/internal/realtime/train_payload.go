package realtime

import (
	"encoding/json"

	"railway-map-backend/internal/model"
)

// normalizeTrain preserves the original payload, updating only the passenger
// field when an older plugin sends names or omits the list.
func normalizeTrain(raw json.RawMessage) (string, json.RawMessage, bool) {
	var train model.Train
	if err := json.Unmarshal(raw, &train); err == nil && train.Passengers != nil {
		for _, player := range train.Passengers {
			if player.Name == "" {
				return "", nil, false
			}
		}
		return train.TrainID, raw, train.TrainID != ""
	}

	var fields map[string]json.RawMessage
	if err := json.Unmarshal(raw, &fields); err != nil || fields == nil {
		return "", nil, false
	}
	var names []string
	if passengers := fields["passengers"]; passengers != nil {
		if err := json.Unmarshal(passengers, &names); err != nil {
			return "", nil, false
		}
	}
	players := make([]model.Player, 0, len(names))
	for _, name := range names {
		players = append(players, model.Player{Name: name})
	}
	fields["passengers"], _ = json.Marshal(players)
	normalized, err := json.Marshal(fields)
	if err != nil {
		return "", nil, false
	}
	train = model.Train{}
	if err := json.Unmarshal(normalized, &train); err != nil || train.TrainID == "" {
		return "", nil, false
	}
	return train.TrainID, normalized, true
}
