package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"

	"golang.org/x/time/rate"

	"railway-map-backend/internal/model"
	"railway-map-backend/internal/routing"
)

type RouteQuerier interface {
	Query(context.Context, string, string) ([]model.RoutePath, error)
}

type RouteHandler struct {
	requirePlayer  RequirePlayerFunc
	routing        RouteQuerier
	routeRateLimit func() float64
	limits         playerLimits
	queries        queryTracker
	logger         *slog.Logger
}

// RouteQuery 处理路线/车票查询（需登录，按玩家限流；同一玩家发起新查询会取消其尚未完成的旧查询，
// 保证客户端最终只看到最新一次查询的结果）。
func (a *RouteHandler) RouteQuery(w http.ResponseWriter, r *http.Request) {
	player := a.requirePlayer(w, r)
	if player == nil {
		return
	}
	if a.routing == nil {
		writeError(w, http.StatusServiceUnavailable, "route-query-disabled", "路线查询暂不可用")
		return
	}
	if !a.allowQuery(player.UUID) {
		writeError(w, http.StatusTooManyRequests, "rate-limited", "查询过于频繁，请稍后再试")
		return
	}

	var req struct {
		StartStation string `json:"startStation"`
		EndStation   string `json:"endStation"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.StartStation == "" || req.EndStation == "" {
		writeError(w, http.StatusBadRequest, "bad-request", "请求体无效")
		return
	}

	ctx, finish := a.queries.begin(player.UUID, r.Context())
	defer finish()

	candidates, err := a.routing.Query(ctx, req.StartStation, req.EndStation)
	if err != nil {
		if errors.Is(err, routing.ErrComputeTimeout) {
			// 单次计算超过 route.computeTimeoutMs 仍未算出任何结果（与下面的"被取代"是不同语义：
			// 这里是计算本身太贵，不是被同玩家的新查询取消）。未写入缓存，客户端可直接重试。
			writeError(w, http.StatusGatewayTimeout, "compute-timeout", "路线计算超时，请稍后重试或更换起终点")
			return
		}
		if errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded) {
			// 已被同一玩家的下一次查询取消（或客户端/服务端超时），对端已经在等待更新的响应，
			// 无需再写结果。routing.Service.Query 内部计算不会因此中断，仍会跑完并写入缓存。
			writeError(w, http.StatusConflict, "superseded", "已有更新的查询")
			return
		}
		if errors.Is(err, routing.ErrNoData) {
			writeError(w, http.StatusServiceUnavailable, "no-geo", "地图数据尚未就绪")
			return
		}
		a.logger.Warn("Route query failed", "err", err, "player", player.UUID)
		writeError(w, http.StatusInternalServerError, "route-query-failed", "路线查询失败")
		return
	}
	writeJSON(w, http.StatusOK, candidates)
}

func (a *RouteHandler) allowQuery(uuid string) bool {
	limit := 3.0
	if a.routeRateLimit != nil {
		if v := a.routeRateLimit(); v > 0 {
			limit = v
		}
	}

	return a.limits.allow(uuid, rate.Limit(limit), int(limit)+1)
}
