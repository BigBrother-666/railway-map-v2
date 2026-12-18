package store

import (
	"time"
)

// LogPurchase 记录一次在线购票（成功与否都记，便于排障 / 统计）。
func (s *Store) LogPurchase(requestID, playerUUID, playerName, nodeIDs string, success bool, reason string, price float64) error {
	var query string
	if s.dialect == dialectMySQL {
		query = `INSERT INTO purchase_log
			(request_id, player_uuid, player_name, node_ids, success, reason, price, created_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?)
			ON DUPLICATE KEY UPDATE
				player_uuid = VALUES(player_uuid),
				player_name = VALUES(player_name),
				node_ids = VALUES(node_ids),
				success = VALUES(success),
				reason = VALUES(reason),
				price = VALUES(price),
				created_at = VALUES(created_at)`
	} else {
		query = `INSERT OR REPLACE INTO purchase_log
			(request_id, player_uuid, player_name, node_ids, success, reason, price, created_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
	}
	_, err := s.db.Exec(
		query,
		requestID, playerUUID, playerName, nodeIDs, boolToInt(success), reason, price, time.Now().UnixMilli(),
	)
	return err
}
