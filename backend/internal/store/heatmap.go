package store

import (
	"context"
	"database/sql"
	"encoding/json"
)

// WalkHeatmapRides streams only the fields needed for aggregate counts.
func (s *Store) WalkHeatmapRides(ctx context.Context, start, end int64, visit func(nodes, lines, hints []string)) error {
	rows, err := s.db.QueryContext(ctx, `SELECT node_ids, line_ids, segment_line_ids FROM ride_history WHERE ended_at >= ? AND ended_at < ?`, start, end)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var nodes, lines, hints sql.NullString
		if err := rows.Scan(&nodes, &lines, &hints); err != nil {
			return err
		}
		fields := [3][]string{}
		for i, raw := range []sql.NullString{nodes, lines, hints} {
			if raw.Valid && raw.String != "" {
				if err := json.Unmarshal([]byte(raw.String), &fields[i]); err != nil {
					return err
				}
			}
		}
		visit(fields[0], fields[1], fields[2])
	}
	return rows.Err()
}
