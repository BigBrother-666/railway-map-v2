package httpapi

import (
	"errors"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"

	"railway-map-backend/internal/avatar"
)

type AvatarHandler struct {
	service *avatar.Service
}

func NewAvatarHandler(service *avatar.Service) *AvatarHandler {
	return &AvatarHandler{service: service}
}

func (a *AvatarHandler) Get(w http.ResponseWriter, r *http.Request) {
	png, err := a.service.PNG(r.Context(), chi.URLParam(r, "uuid"))
	switch {
	case errors.Is(err, avatar.ErrInvalidUUID):
		writeError(w, http.StatusBadRequest, "bad-uuid", "玩家 UUID 无效")
	case errors.Is(err, avatar.ErrNoSkin):
		w.Header().Set("Cache-Control", publicMaxAge(avatar.MissingTTL))
		writeError(w, http.StatusNotFound, "no-skin", "玩家皮肤不存在")
	case err != nil:
		w.Header().Set("Cache-Control", "no-store")
		writeError(w, http.StatusBadGateway, "skin-upstream-error", "玩家头像暂不可用")
	default:
		w.Header().Set("Content-Type", "image/png")
		w.Header().Set("Cache-Control", publicMaxAge(avatar.SuccessTTL))
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(png)
	}
}

func publicMaxAge(ttl time.Duration) string {
	return "public, max-age=" + strconv.Itoa(int(ttl/time.Second))
}
