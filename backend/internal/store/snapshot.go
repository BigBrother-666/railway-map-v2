package store

import (
	"database/sql"
	"time"
)

// Snapshot 是一份缓存快照（geo / lines / systems）。
type Snapshot struct {
	Version   string
	Payload   []byte
	UpdatedAt int64
}

// SaveSnapshot 落库一份快照（按 key 覆盖）。
func (s *Store) SaveSnapshot(key, version string, payload []byte) error {
	var query string
	if s.dialect == dialectMySQL {
		query = "INSERT INTO kv_snapshot (`key`, version, payload, updated_at) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE version = VALUES(version), payload = VALUES(payload), updated_at = VALUES(updated_at)"
	} else {
		query = `INSERT OR REPLACE INTO kv_snapshot (key, version, payload, updated_at) VALUES (?, ?, ?, ?)`
	}
	_, err := s.db.Exec(query, key, version, payload, time.Now().UnixMilli())
	return err
}

// LoadSnapshot 读取一份快照；不存在返回 (nil, nil)。
func (s *Store) LoadSnapshot(key string) (*Snapshot, error) {
	keyColumn := "key"
	if s.dialect == dialectMySQL {
		keyColumn = "`key`"
	}
	row := s.db.QueryRow(`SELECT version, payload, updated_at FROM kv_snapshot WHERE `+keyColumn+` = ?`, key)
	var snap Snapshot
	if err := row.Scan(&snap.Version, &snap.Payload, &snap.UpdatedAt); err != nil {
		if err == sql.ErrNoRows {
			return nil, nil
		}
		return nil, err
	}
	return &snap, nil
}
