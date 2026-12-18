package httpapi

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"

	"railway-map-backend/internal/config"
	"railway-map-backend/internal/geo"
	"railway-map-backend/internal/model"
	"railway-map-backend/internal/realtime"
	"railway-map-backend/internal/tilesource"
)

type MapHandler struct {
	cache           *geo.Cache
	agg             *realtime.Aggregator
	plugin          PluginStatus
	frontend        func() config.FrontendConfig
	tiles           *tilesource.Service
	testAuthEnabled bool
	testAuthUUIDs   []string
}

// Health 存活探针。
func (a *MapHandler) Health(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

// Config 返回前端运行时配置与世界底图（静态 worldTiles 与外部地图来源合并后的结果）。
func (a *MapHandler) Config(w http.ResponseWriter, r *http.Request) {
	var worldTiles map[string]config.WorldTileConfig
	if a.tiles != nil {
		worldTiles = a.tiles.WorldTiles()
	}
	writeJSON(w, http.StatusOK, model.FrontendBootstrap{
		FrontendConfig:  a.frontend(),
		WorldTiles:      worldTiles,
		TestAuthEnabled: a.testAuthEnabled,
		TestAuthUUIDs:   a.testAuthUUIDs,
	})
}

// Meta 返回 geo 版本、插件在线状态、服务器时间。
func (a *MapHandler) Meta(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, model.Meta{
		GeoVersion: a.cache.GeoVersion(),
		Online:     a.plugin.Online(),
		ServerTime: time.Now().UnixMilli(),
	})
}

// Geojson 返回合并后的 FeatureCollection（带 version 头，支持 ETag 协商）。
func (a *MapHandler) Geojson(w http.ResponseWriter, r *http.Request) {
	payload, version := a.cache.Geojson()
	if payload == nil {
		writeError(w, http.StatusNotFound, "no-geo", "geojson 尚未就绪")
		return
	}
	if match := r.Header.Get("If-None-Match"); match != "" && match == version {
		w.WriteHeader(http.StatusNotModified)
		return
	}
	w.Header().Set("ETag", version)
	w.Header().Set("X-Geo-Version", version)
	writeRaw(w, http.StatusOK, payload)
}

// Tile 代理外部地图瓦片（GET /api/v1/tiles/{source}/{world}/{z}/{x}/{y}）。上游地址只由服务器配置的来源
// 与已发现的世界拼出，z/x/y 为整数，不会成为开放代理；与 dynmap 网页一样无需登录。
func (a *MapHandler) Tile(w http.ResponseWriter, r *http.Request) {
	if a.tiles == nil {
		writeError(w, http.StatusNotFound, "not-found", "瓦片不存在")
		return
	}
	z, x, y, ok := tilesource.ParseTileCoords(chi.URLParam(r, "z"), chi.URLParam(r, "x"), chi.URLParam(r, "y"))
	if !ok {
		writeError(w, http.StatusBadRequest, "bad-request", "瓦片坐标无效")
		return
	}
	tile, err := a.tiles.Fetch(r.Context(), chi.URLParam(r, "source"), chi.URLParam(r, "world"), z, x, y)
	if errors.Is(err, tilesource.ErrNotFound) {
		writeError(w, http.StatusNotFound, "not-found", "瓦片不存在")
		return
	}
	if err != nil {
		// 不记日志：瓦片请求量大，上游抖动时会刷屏；上游整体不可用由来源发现日志体现
		writeError(w, http.StatusBadGateway, "upstream-error", "上游地图不可用")
		return
	}
	w.Header().Set("Content-Type", tile.ContentType)
	w.Header().Set("Cache-Control", "public, max-age="+strconv.Itoa(a.tiles.BrowserMaxAge()))
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(tile.Data)
}

// Heatmap 仅返回指定世界的区段汇总，统计窗口由服务器配置决定。
func (a *MapHandler) Heatmap(w http.ResponseWriter, r *http.Request) {
	world := r.URL.Query().Get("world")
	if world == "" {
		writeError(w, http.StatusBadRequest, "bad-request", "缺少世界")
		return
	}
	result, err := a.cache.Heatmap(r.Context(), world, a.frontend().HeatmapDays, time.Now())
	switch {
	case errors.Is(err, geo.ErrHeatmapWorld):
		writeError(w, http.StatusBadRequest, "unknown-world", "未知世界")
	case errors.Is(err, geo.ErrHeatmapNotReady):
		writeError(w, http.StatusServiceUnavailable, "no-geo", "热力图尚未就绪")
	case err != nil:
		writeError(w, http.StatusInternalServerError, "heatmap-failed", "客流统计失败")
	default:
		writeJSON(w, http.StatusOK, result)
	}
}

// Lines / Systems 返回线路 / 系统数组（原始 JSON 透传）。
func (a *MapHandler) Lines(w http.ResponseWriter, r *http.Request) {
	if b, _ := a.cache.Lines(); b != nil {
		writeRaw(w, http.StatusOK, b)
		return
	}
	writeRaw(w, http.StatusOK, []byte("[]"))
}

func (a *MapHandler) Systems(w http.ResponseWriter, r *http.Request) {
	if b := a.cache.Systems(); b != nil {
		writeRaw(w, http.StatusOK, b)
		return
	}
	writeRaw(w, http.StatusOK, []byte("[]"))
}

// Stations 返回车站别名映射与站组：{ "aliases": {中文站名: 别名}, "groups": {组名: [站名...]} }；
// 插件从未推送过时返回两个空对象。
func (a *MapHandler) Stations(w http.ResponseWriter, r *http.Request) {
	if b, _ := a.cache.Stations(); b != nil {
		writeRaw(w, http.StatusOK, b)
		return
	}
	writeRaw(w, http.StatusOK, []byte(`{"aliases":{},"groups":{}}`))
}

// Trains 返回当前所有列车快照（WS 之外的一次性拉取）。
func (a *MapHandler) Trains(w http.ResponseWriter, r *http.Request) {
	snapshot := a.agg.Snapshot()
	if snapshot == nil {
		snapshot = []json.RawMessage{}
	}
	writeJSON(w, http.StatusOK, snapshot)
}
