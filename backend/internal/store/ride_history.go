package store

import (
	"database/sql"
	"encoding/json"

	"railway-map-backend/internal/model"
	"railway-map-backend/internal/ride"
)

func (s *Store) InsertRideHistory(h ride.History) error {
	nodeJSON, _ := json.Marshal(h.NodeIDs)
	if h.LineIDs == nil {
		h.LineIDs = []string{}
	}
	lineJSON, _ := json.Marshal(h.LineIDs)
	segmentJSON := nullableJSON(h.SegmentLineIDs)
	var geomJSON any
	if h.Geometry != nil {
		if b, err := json.Marshal(h.Geometry); err == nil {
			geomJSON = string(b)
		}
	}
	// 普通车补发时线路可能已被删除，无法重新推算的里程沿用首次记录。
	var query string
	if s.dialect == dialectMySQL {
		query = `INSERT INTO ride_history
			(player_uuid, player_name, train_id, train_type, express, started_at, ended_at, distance,
			 start_station, end_station, paid_fare, node_ids, geometry, line_ids, segment_line_ids)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		 ON DUPLICATE KEY UPDATE
			player_name = VALUES(player_name),
			train_type = VALUES(train_type),
			express = VALUES(express),
			ended_at = VALUES(ended_at),
			distance = CASE WHEN VALUES(express) = 0 AND VALUES(distance) = 0 THEN distance ELSE VALUES(distance) END,
			start_station = VALUES(start_station),
			end_station = VALUES(end_station),
			paid_fare = VALUES(paid_fare),
			node_ids = VALUES(node_ids),
			line_ids = VALUES(line_ids),
			segment_line_ids = VALUES(segment_line_ids),
			geometry = COALESCE(geometry, VALUES(geometry))`
	} else {
		query = `INSERT INTO ride_history
			(player_uuid, player_name, train_id, train_type, express, started_at, ended_at, distance,
			 start_station, end_station, paid_fare, node_ids, geometry, line_ids, segment_line_ids)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		 ON CONFLICT(player_uuid, train_id, started_at) DO UPDATE SET
			player_name = excluded.player_name,
			train_type = excluded.train_type,
			express = excluded.express,
			ended_at = excluded.ended_at,
			distance = CASE WHEN excluded.express = 0 AND excluded.distance = 0 THEN ride_history.distance ELSE excluded.distance END,
			start_station = excluded.start_station,
			end_station = excluded.end_station,
			paid_fare = excluded.paid_fare,
			node_ids = excluded.node_ids,
			line_ids = excluded.line_ids,
			segment_line_ids = excluded.segment_line_ids,
			geometry = COALESCE(ride_history.geometry, excluded.geometry)`
	}
	_, err := s.db.Exec(
		query,
		h.PlayerUUID, h.PlayerName, h.TrainID, h.TrainType, boolToInt(h.Express),
		h.StartedAt, h.EndedAt, round2(h.Distance), h.StartStation, h.EndStation,
		round2(h.PaidFare), string(nodeJSON), geomJSON, string(lineJSON), segmentJSON,
	)
	return err
}

func (s *Store) ListRideHistory(playerUUID string, page, pageSize int) (model.RideHistoryResponse, error) {
	if page < 1 {
		page = 1
	}
	if pageSize < 1 {
		pageSize = 10
	}
	if pageSize > 50 {
		pageSize = 50
	}
	var total int
	if err := s.db.QueryRow(`SELECT COUNT(*) FROM ride_history WHERE player_uuid = ?`, playerUUID).Scan(&total); err != nil {
		return model.RideHistoryResponse{}, err
	}
	offset := (page - 1) * pageSize
	rows, err := s.db.Query(
		`SELECT id, train_id, train_type, express, started_at, ended_at, distance,
			start_station, end_station, paid_fare, node_ids, geometry, line_ids, segment_line_ids
		 FROM ride_history WHERE player_uuid = ?
		 ORDER BY ended_at DESC, id DESC LIMIT ? OFFSET ?`,
		playerUUID, pageSize, offset,
	)
	if err != nil {
		return model.RideHistoryResponse{}, err
	}
	defer rows.Close()

	items := make([]model.RideHistoryItem, 0, pageSize)
	for rows.Next() {
		var item model.RideHistoryItem
		var express int
		var nodeJSON string
		var geomJSON, lineJSON, segmentJSON sql.NullString
		if err := rows.Scan(&item.ID, &item.TrainID, &item.TrainType, &express, &item.StartedAt, &item.EndedAt,
			&item.Distance, &item.StartStation, &item.EndStation, &item.PaidFare, &nodeJSON, &geomJSON, &lineJSON, &segmentJSON); err != nil {
			return model.RideHistoryResponse{}, err
		}
		item.Express = intToBool(express)
		_ = json.Unmarshal([]byte(nodeJSON), &item.NodeIDs)
		if lineJSON.Valid && lineJSON.String != "" {
			_ = json.Unmarshal([]byte(lineJSON.String), &item.LineIDs)
		}
		if segmentJSON.Valid && segmentJSON.String != "" {
			_ = json.Unmarshal([]byte(segmentJSON.String), &item.SegmentLineIDs)
		}
		if geomJSON.Valid && geomJSON.String != "" {
			var geom model.RouteGeometry
			if json.Unmarshal([]byte(geomJSON.String), &geom) == nil {
				item.Geometry = &geom
			}
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return model.RideHistoryResponse{}, err
	}
	totalPages := 0
	if total > 0 {
		totalPages = (total + pageSize - 1) / pageSize
	}
	return model.RideHistoryResponse{
		Items: items, Page: page, PageSize: pageSize, Total: total, TotalPages: totalPages,
	}, nil
}
