package httpapi

import (
	"log/slog"
	"net/http"

	"railway-map-backend/internal/model"
)

type HistoryReader interface {
	ListRideHistory(playerUUID string, page, pageSize int) (model.RideHistoryResponse, error)
}

type HistoryHandler struct {
	requirePlayer RequirePlayerFunc
	store         HistoryReader
	logger        *slog.Logger
}

func (a *HistoryHandler) MyRideHistory(w http.ResponseWriter, r *http.Request) {
	player := a.requirePlayer(w, r)
	if player == nil {
		return
	}
	if a.store == nil {
		writeError(w, http.StatusServiceUnavailable, "history-disabled", "乘车历史不可用")
		return
	}
	page := parsePositiveInt(r.URL.Query().Get("page"), 1)
	pageSize := parsePositiveInt(r.URL.Query().Get("pageSize"), 10)
	resp, err := a.store.ListRideHistory(player.UUID, page, pageSize)
	if err != nil {
		a.logger.Warn("Failed to read ride history", "err", err)
		writeError(w, http.StatusInternalServerError, "history-failed", "读取乘车历史失败")
		return
	}
	writeJSON(w, http.StatusOK, resp)
}
