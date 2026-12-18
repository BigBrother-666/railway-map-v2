package httpapi

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"time"

	"railway-map-backend/internal/auth"
	"railway-map-backend/internal/model"
)

type RequirePlayerFunc func(http.ResponseWriter, *http.Request) *model.Player

type AuthHandler struct {
	auth            *auth.Service
	frontendBaseURL string
	testAuthEnabled bool
	testAuthUUIDs   []string
	logger          *slog.Logger
}

// Login 启动微软登录（302 跳转）。
func (a *AuthHandler) Login(w http.ResponseWriter, r *http.Request) {
	if a.auth == nil || !a.auth.OAuthConfigured() {
		writeError(w, http.StatusServiceUnavailable, "auth-disabled", "登录未配置")
		return
	}
	state := randomState()
	http.SetCookie(w, &http.Cookie{
		Name: "bcts_oauth_state", Value: state, Path: "/", HttpOnly: true,
		SameSite: http.SameSiteLaxMode, Expires: time.Now().Add(10 * time.Minute),
	})
	http.Redirect(w, r, a.auth.AuthCodeURL(state), http.StatusFound)
}

// Callback 处理 OAuth 回调：校验 state、换取 profile、校验白名单、签发会话。
func (a *AuthHandler) Callback(w http.ResponseWriter, r *http.Request) {
	if a.auth == nil || !a.auth.OAuthConfigured() {
		writeError(w, http.StatusServiceUnavailable, "auth-disabled", "登录未配置")
		return
	}
	stateCookie, err := r.Cookie("bcts_oauth_state")
	if err != nil || r.URL.Query().Get("state") != stateCookie.Value {
		a.redirectLogin(w, r, "error", "bad-state")
		return
	}
	code := r.URL.Query().Get("code")
	if code == "" {
		a.redirectLogin(w, r, "error", "no-code")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancel()
	player, err := a.auth.Exchange(ctx, code)
	if err != nil {
		if err == auth.ErrNotBound {
			a.logger.Warn("Login rejected for unbound player")
			a.redirectLogin(w, r, "error", "not-bound")
			return
		}
		a.logger.Warn("Login failed", "err", err)
		a.redirectLogin(w, r, "error", "login-failed")
		return
	}
	if err := a.auth.IssueCookie(w, player); err != nil {
		a.logger.Warn("Failed to issue session cookie", "err", err, "player", player.UUID)
		a.redirectLogin(w, r, "error", "session-failed")
		return
	}
	a.logger.Info("Login completed", "player", player.UUID, "name", player.Name)
	a.redirectLogin(w, r, "success", "")
}

// redirectLogin 302 跳转回前端地图页，用 ?login=success|error（失败附 &reason=）告知结果，
// 由前端读取后弹出提示并清理 URL。避免把原始 JSON 直接暴露给用户。
func (a *AuthHandler) redirectLogin(w http.ResponseWriter, r *http.Request, status, reason string) {
	base := strings.TrimRight(a.frontendBaseURL, "/") // 空则兜底为同源根路径
	q := url.Values{}
	q.Set("login", status)
	if reason != "" {
		q.Set("reason", reason)
	}
	http.Redirect(w, r, base+"/?"+q.Encode(), http.StatusFound)
}

func (a *AuthHandler) TestLogin(w http.ResponseWriter, r *http.Request) {
	if !a.testAuthEnabled {
		writeError(w, http.StatusNotFound, "test-auth-disabled", "测试登录未启用")
		return
	}
	if a.auth == nil {
		writeError(w, http.StatusServiceUnavailable, "auth-disabled", "登录未配置")
		return
	}
	var req model.TestLoginRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.UUID == "" {
		writeError(w, http.StatusBadRequest, "bad-request", "请求体无效")
		return
	}
	allowed := false
	for _, uuid := range a.testAuthUUIDs {
		if uuid == req.UUID {
			allowed = true
			break
		}
	}
	if !allowed {
		writeError(w, http.StatusForbidden, "not-allowed", "该 UUID 未在测试登录列表中")
		return
	}
	player := &model.Player{UUID: req.UUID, Name: "Test-" + shortUUID(req.UUID)}
	if err := a.auth.IssueCookie(w, player); err != nil {
		a.logger.Warn("Failed to issue test session cookie", "err", err, "player", player.UUID)
		writeError(w, http.StatusInternalServerError, "session-failed", "签发会话失败")
		return
	}
	a.logger.Info("Test login completed", "player", player.UUID)
	writeJSON(w, http.StatusOK, player)
}

// Me 返回当前登录玩家。
func (a *AuthHandler) Me(w http.ResponseWriter, r *http.Request) {
	player := a.RequirePlayer(w, r)
	if player == nil {
		return
	}
	writeJSON(w, http.StatusOK, player)
}

// Logout 注销会话。
func (a *AuthHandler) Logout(w http.ResponseWriter, r *http.Request) {
	if a.auth != nil {
		a.auth.ClearCookie(w)
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// RequirePlayer 从会话取玩家，未登录写 401 并返回 nil。
func (a *AuthHandler) RequirePlayer(w http.ResponseWriter, r *http.Request) *model.Player {
	if a.auth == nil {
		writeError(w, http.StatusUnauthorized, "unauthorized", "未登录")
		return nil
	}
	player, err := a.auth.PlayerFromRequest(r)
	if err != nil {
		writeError(w, http.StatusUnauthorized, "unauthorized", "未登录")
		return nil
	}
	return player
}

func shortUUID(uuid string) string {
	if len(uuid) >= 8 {
		return uuid[:8]
	}
	return uuid
}
