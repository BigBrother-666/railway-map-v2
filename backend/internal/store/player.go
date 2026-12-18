package store

import (
	"database/sql"
	"time"
)

// UpsertBoundPlayer 登记 / 更新一个允许登录网页的玩家。
func (s *Store) UpsertBoundPlayer(uuid, name string) error {
	var query string
	if s.dialect == dialectMySQL {
		query = `INSERT INTO bound_players (uuid, name, bound_at) VALUES (?, ?, ?)
			ON DUPLICATE KEY UPDATE name = VALUES(name), bound_at = VALUES(bound_at)`
	} else {
		query = `INSERT OR REPLACE INTO bound_players (uuid, name, bound_at) VALUES (?, ?, ?)`
	}
	_, err := s.db.Exec(query, uuid, name, time.Now().UnixMilli())
	return err
}

// DeleteBoundPlayer 移除一个绑定。
func (s *Store) DeleteBoundPlayer(uuid string) error {
	_, err := s.db.Exec(`DELETE FROM bound_players WHERE uuid = ?`, uuid)
	return err
}

// IsBoundPlayer 判断某玩家是否已绑定网页登录。
func (s *Store) IsBoundPlayer(uuid string) (bool, error) {
	row := s.db.QueryRow(`SELECT 1 FROM bound_players WHERE uuid = ?`, uuid)
	var one int
	if err := row.Scan(&one); err != nil {
		if err == sql.ErrNoRows {
			return false, nil
		}
		return false, err
	}
	return true, nil
}
