package store

import (
	"encoding/json"
	"math"
)

func boolToInt(b bool) int {
	if b {
		return 1
	}
	return 0
}

func intToBool(v int) bool {
	return v != 0
}

// nullableJSON 把字符串数组序列化为 JSON；空数组写 NULL。
func nullableJSON(ids []string) any {
	if len(ids) == 0 {
		return nil
	}
	b, _ := json.Marshal(ids)
	return string(b)
}

func round2(v float64) float64 {
	return math.Round(v*100) / 100
}
