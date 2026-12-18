package store

import (
	"database/sql"
	"encoding/json"
	"time"

	"railway-map-backend/internal/model"
	"railway-map-backend/internal/ride"
)

// RecordRidePayment stores the one-time pass payment metadata for an express ride.
func (s *Store) RecordRidePayment(pay model.RidePaymentData) error {
	if pay.PaidAt <= 0 {
		pay.PaidAt = time.Now().UnixMilli()
	}
	if pay.TrainType == "" {
		if pay.Express {
			pay.TrainType = "express"
		} else {
			pay.TrainType = "common"
		}
	}
	if err := s.upsertRidePlayer(pay.Player, pay.PaidAt); err != nil {
		return err
	}
	routeJSON, _ := json.Marshal(pay.RouteNodeIDs)
	routeLineJSON := nullableJSON(pay.RouteLineIDs)
	var query string
	if s.dialect == dialectMySQL {
		query = `INSERT INTO ride_payments
			(train_id, player_uuid, player_name, train_type, express, start_station, end_station,
			 distance, paid_fare, route_node_ids, route_line_ids, paid_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		 ON DUPLICATE KEY UPDATE
			player_name = VALUES(player_name),
			train_type = VALUES(train_type),
			express = VALUES(express),
			start_station = VALUES(start_station),
			end_station = VALUES(end_station),
			distance = VALUES(distance),
			paid_fare = VALUES(paid_fare),
			route_node_ids = VALUES(route_node_ids),
			route_line_ids = VALUES(route_line_ids),
			paid_at = VALUES(paid_at)`
	} else {
		query = `INSERT OR REPLACE INTO ride_payments
			(train_id, player_uuid, player_name, train_type, express, start_station, end_station,
			 distance, paid_fare, route_node_ids, route_line_ids, paid_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
	}
	_, err := s.db.Exec(
		query,
		pay.TrainID, pay.Player.UUID, pay.Player.Name, pay.TrainType, boolToInt(pay.Express),
		pay.StartStation, pay.EndStation, round2(pay.Distance), round2(pay.PaidFare), string(routeJSON), routeLineJSON, pay.PaidAt,
	)
	return err
}

func (s *Store) LoadRidePayment(playerUUID, trainID string) (*ride.Payment, error) {
	row := s.db.QueryRow(
		`SELECT train_id, player_uuid, player_name, train_type, express, start_station, end_station,
			distance, paid_fare, route_node_ids, route_line_ids, paid_at
		 FROM ride_payments WHERE player_uuid = ? AND train_id = ?`,
		playerUUID, trainID,
	)
	var pay ride.Payment
	var express int
	var routeJSON string
	var routeLineJSON sql.NullString
	if err := row.Scan(&pay.TrainID, &pay.PlayerUUID, &pay.PlayerName, &pay.TrainType, &express,
		&pay.StartStation, &pay.EndStation, &pay.Distance, &pay.PaidFare, &routeJSON, &routeLineJSON, &pay.PaidAt); err != nil {
		if err == sql.ErrNoRows {
			return nil, nil
		}
		return nil, err
	}
	pay.Express = intToBool(express)
	_ = json.Unmarshal([]byte(routeJSON), &pay.RouteNodeIDs)
	if routeLineJSON.Valid && routeLineJSON.String != "" {
		_ = json.Unmarshal([]byte(routeLineJSON.String), &pay.RouteLineIDs)
	}
	return &pay, nil
}
