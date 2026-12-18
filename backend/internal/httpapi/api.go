// Package httpapi 提供前端 REST 接口。
package httpapi

import (
	"log/slog"
	"strconv"
	"time"

	"railway-map-backend/internal/auth"
	"railway-map-backend/internal/config"
	"railway-map-backend/internal/geo"
	"railway-map-backend/internal/realtime"
	"railway-map-backend/internal/tilesource"
)

// PluginStatus 暴露插件连通状态（由 pluginlink.Server 实现）。
type PluginStatus interface {
	Online() bool
}

// API 仅用于路由装配，各组处理器只持有各自使用的依赖。
type API struct {
	Map     *MapHandler
	Auth    *AuthHandler
	History *HistoryHandler
	Orders  *PurchaseHandler
	Routes  *RouteHandler
}

// Options 聚合构建 API 所需依赖。
type Options struct {
	Cache    *geo.Cache
	Agg      *realtime.Aggregator
	Plugin   PluginStatus
	Purchase PurchaseSubmitter
	Auth     *auth.Service
	Store    interface {
		PurchaseLogger
		HistoryReader
	}
	// Frontend 返回当前生效的前端运行时配置。
	Frontend func() config.FrontendConfig
	// Tiles 是世界底图服务（静态 worldTiles + 外部地图来源）。
	Tiles           *tilesource.Service
	FrontendBaseURL string
	TestAuthEnabled bool
	TestAuthUUIDs   []string
	// PurchaseMinInterval 返回同一玩家两次购票的最小间隔（nil 或 <=0 时购票不限频）。
	PurchaseMinInterval func() time.Duration
	// Routing 是路线/车票查询服务（nil 时 RouteQuery 返回 503）。
	Routing RouteQuerier
	// RouteQueryRateLimitPerSecond 返回单个登录玩家每秒最多发起的路线查询请求数（读当前配置）。
	RouteQueryRateLimitPerSecond func() float64
	Logger                       *slog.Logger
}

func New(o Options) *API {
	login := &AuthHandler{
		auth: o.Auth, frontendBaseURL: o.FrontendBaseURL, logger: o.Logger,
		testAuthEnabled: o.TestAuthEnabled, testAuthUUIDs: o.TestAuthUUIDs,
	}
	return &API{
		Auth: login,
		Map: &MapHandler{
			cache: o.Cache, agg: o.Agg, plugin: o.Plugin, frontend: o.Frontend, tiles: o.Tiles,
			testAuthEnabled: o.TestAuthEnabled, testAuthUUIDs: o.TestAuthUUIDs,
		},
		History: &HistoryHandler{requirePlayer: login.RequirePlayer, store: o.Store, logger: o.Logger},
		Orders: &PurchaseHandler{
			requirePlayer: login.RequirePlayer, plugin: o.Plugin, purchase: o.Purchase,
			store: o.Store, purchaseMinInterval: o.PurchaseMinInterval, logger: o.Logger,
		},
		Routes: &RouteHandler{
			requirePlayer: login.RequirePlayer, routing: o.Routing,
			routeRateLimit: o.RouteQueryRateLimitPerSecond, logger: o.Logger,
		},
	}
}

func parsePositiveInt(s string, fallback int) int {
	v, err := strconv.Atoi(s)
	if err != nil || v <= 0 {
		return fallback
	}
	return v
}
