package store

import (
	"encoding/json"
	"time"

	"railway-map-backend/internal/model"
	"railway-map-backend/internal/ride"
)

// RecordRideEvent stores one triggered platform/bcswitcher event, recording the
// set of players aboard the train at that node. Ride history is built later from
// these events when the train is removed (see ride.Service.FinalizeRide).
func (s *Store) RecordRideEvent(ev model.RideEventData) error {
	// 离线补发去重：同一 eventId 只落库一次
	if exists, err := s.rideEventExists(ev.EventID); err != nil || exists {
		return err
	}
	if ev.ArrivedAt <= 0 {
		ev.ArrivedAt = time.Now().UnixMilli()
	}
	if ev.TrainType == "" {
		if ev.Express {
			ev.TrainType = "express"
		} else {
			ev.TrainType = "common"
		}
	}
	uuids := make([]string, 0, len(ev.Passengers))
	for _, p := range ev.Passengers {
		if p.UUID == "" {
			continue
		}
		uuids = append(uuids, p.UUID)
		if err := s.upsertRidePlayer(p, ev.ArrivedAt); err != nil {
			return err
		}
	}
	uuidsJSON, _ := json.Marshal(uuids)
	var eventID any // 旧版插件不带 eventId：写 NULL，不参与唯一索引
	if ev.EventID != "" {
		eventID = ev.EventID
	}
	res, err := s.db.Exec(
		`INSERT INTO ride_events
			(train_id, train_type, node_id, station_name, express, line_id, arrived_at, player_uuids, event_id)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		ev.TrainID, ev.TrainType, ev.NodeID, ev.StationName, boolToInt(ev.Express), ev.LineID, ev.ArrivedAt, string(uuidsJSON), eventID,
	)
	if err != nil {
		return err
	}
	id, err := res.LastInsertId()
	if err != nil {
		return err
	}
	for _, u := range uuids {
		if _, err := s.db.Exec(s.insertIgnore("ride_event_players", "event_id, player_uuid", "?, ?"), id, u); err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) upsertRidePlayer(player model.Player, updatedAt int64) error {
	if player.UUID == "" {
		return nil
	}
	var query string
	if s.dialect == dialectMySQL {
		query = `INSERT INTO ride_players (uuid, name, updated_at) VALUES (?, ?, ?)
		 ON DUPLICATE KEY UPDATE name = VALUES(name), updated_at = VALUES(updated_at)`
	} else {
		query = `INSERT INTO ride_players (uuid, name, updated_at) VALUES (?, ?, ?)
		 ON CONFLICT(uuid) DO UPDATE SET name = excluded.name, updated_at = excluded.updated_at`
	}
	_, err := s.db.Exec(query, player.UUID, player.Name, updatedAt)
	return err
}

// ListRideEvents 按到达时间返回列车事件，同一时刻按写入顺序排列。
func (s *Store) ListRideEvents(trainID string) ([]ride.Event, error) {
	rows, err := s.db.Query(
		`SELECT node_id, station_name, COALESCE(line_id, ''), train_type, express, arrived_at, player_uuids
		 FROM ride_events WHERE train_id = ? ORDER BY arrived_at ASC, id ASC`,
		trainID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var events []ride.Event
	for rows.Next() {
		var ev ride.Event
		var express int
		var uuidsJSON string
		if err := rows.Scan(&ev.NodeID, &ev.StationName, &ev.LineID, &ev.TrainType, &express, &ev.ArrivedAt, &uuidsJSON); err != nil {
			return nil, err
		}
		ev.Express = intToBool(express)
		_ = json.Unmarshal([]byte(uuidsJSON), &ev.Players)
		events = append(events, ev)
	}
	return events, rows.Err()
}

// RidePlayerName resolves a player's display name from ride_players; "" if unknown.
func (s *Store) RidePlayerName(uuid string) string {
	var name string
	if err := s.db.QueryRow(`SELECT name FROM ride_players WHERE uuid = ?`, uuid).Scan(&name); err != nil {
		return ""
	}
	return name
}
