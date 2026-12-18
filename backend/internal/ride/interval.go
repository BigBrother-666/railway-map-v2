package ride

import "slices"

// lineIDsBetween 按乘车顺序收集 [from, to] 时间区间内经过的线路 ID（去重，保持首次出现顺序）。
func lineIDsBetween(stops []playerNodeStop, from, to int64) []string {
	out := []string{}
	for _, st := range stops {
		if st.arrivedAt < from || st.arrivedAt > to || st.lineID == "" || slices.Contains(out, st.lineID) {
			continue
		}
		out = append(out, st.lineID)
	}
	return out
}
