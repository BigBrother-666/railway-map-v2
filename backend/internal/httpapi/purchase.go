package httpapi

import (
	"encoding/json"
	"log/slog"
	"net/http"
	"time"

	"golang.org/x/time/rate"

	"railway-map-backend/internal/model"
)

type PurchaseLogger interface {
	LogPurchase(requestID, playerUUID, playerName, nodeIDs string, success bool, reason string, price float64) error
}

type PurchaseSubmitter interface {
	Submit(string, string, model.PurchaseRequest) model.PurchaseResult
}

type PurchaseHandler struct {
	requirePlayer       RequirePlayerFunc
	plugin              PluginStatus
	purchase            PurchaseSubmitter
	store               PurchaseLogger
	purchaseMinInterval func() time.Duration
	limits              playerLimits
	logger              *slog.Logger
}

// Purchase 处理在线购票（需登录）。
func (a *PurchaseHandler) Purchase(w http.ResponseWriter, r *http.Request) {
	player := a.requirePlayer(w, r)
	if player == nil {
		return
	}
	var req model.PurchaseRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "bad-request", "请求体无效")
		return
	}
	if len(req.NodeIDs) < 2 {
		writeError(w, http.StatusBadRequest, "bad-route", "路线节点不足")
		return
	}
	if a.purchase == nil || !a.plugin.Online() {
		a.logger.Warn("Purchase rejected because plugin is offline", "player", player.UUID)
		writeError(w, http.StatusServiceUnavailable, "plugin-offline", "游戏服务器暂时无法购票")
		return
	}
	// 购票频率限制：同一玩家两次购票间隔过短则拒绝，减轻服务器压力。
	// 联程票续段（throughContinuation）属于同一次购票动作，跳过间隔检查，避免第二段被冷却拦下。
	if !a.allowPurchase(player.UUID, req.ThroughContinuation) {
		a.logger.Info("Purchase rejected due to rate limit", "player", player.UUID)
		writeJSON(w, http.StatusOK, model.PurchaseResult{Success: false, Reason: "rate-limited"})
		return
	}
	a.logger.Info("Purchase request submitted", "player", player.UUID, "nodes", len(req.NodeIDs))
	result := a.purchase.Submit(player.UUID, player.Name, req)
	if a.store != nil {
		nodeIDs, _ := json.Marshal(req.NodeIDs)
		_ = a.store.LogPurchase(result.RequestID, player.UUID, player.Name, string(nodeIDs),
			result.Success, result.Reason, result.Price)
	}
	a.logger.Info("Purchase request completed", "requestId", result.RequestID, "player", player.UUID, "success", result.Success, "reason", result.Reason, "price", result.Price)
	writeJSON(w, http.StatusOK, result)
}

// allowPurchase 判断该玩家此刻是否允许购票（距上次购票已超过最小间隔）。用每玩家一个
// burst=1 的 token bucket 实现「最小间隔」：每 purchaseMinInterval 恢复 1 个令牌。
// continuation=true（联程票续段）跳过间隔检查，但仍消耗令牌，使整程结束后正常计冷却。
// minInterval<=0 时不限频。
func (a *PurchaseHandler) allowPurchase(uuid string, continuation bool) bool {
	if a.purchaseMinInterval == nil {
		return true
	}
	interval := a.purchaseMinInterval()
	if interval <= 0 {
		return true
	}
	allowed := a.limits.allow(uuid, rate.Every(interval), 1)
	if continuation {
		// 消耗令牌但不判定结果，避免续段被自己的冷却拦下
		return true
	}
	return allowed
}
