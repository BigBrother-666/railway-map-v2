// Package avatar renders Minecraft player heads from Mojang's public skin textures.
package avatar

import (
	"bytes"
	"container/list"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"image/draw"
	"image/png"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"golang.org/x/sync/singleflight"
)

const (
	profileURL   = "https://sessionserver.mojang.com/session/minecraft/profile/"
	textureHost  = "textures.minecraft.net"
	fetchTimeout = 5 * time.Second
	cacheSize    = 2048
	maxFetches   = 8
	maxSkinBytes = 256 << 10

	SuccessTTL  = time.Hour
	MissingTTL  = 5 * time.Minute
	upstreamTTL = 15 * time.Second
)

var (
	ErrInvalidUUID = errors.New("invalid player UUID")
	ErrNoSkin      = errors.New("player skin not found")
	errBusy        = errors.New("skin fetch capacity reached")
)

type cachedAvatar struct {
	id      string
	png     []byte
	err     error
	expires time.Time
}

type Service struct {
	client *http.Client
	flight singleflight.Group
	slots  chan struct{}

	mu    sync.Mutex
	cache map[string]*list.Element
	lru   list.List
}

func New() *Service {
	return &Service{
		client: &http.Client{
			CheckRedirect: func(*http.Request, []*http.Request) error {
				return http.ErrUseLastResponse
			},
		},
		slots: make(chan struct{}, maxFetches),
		cache: make(map[string]*list.Element),
	}
}

// PNG returns a cached or freshly rendered avatar. The bytes are read-only.
func (s *Service) PNG(ctx context.Context, playerID string) ([]byte, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	if len(playerID) != 32 && len(playerID) != 36 {
		return nil, ErrInvalidUUID
	}
	parsed, err := uuid.Parse(playerID)
	if err != nil || parsed == uuid.Nil {
		return nil, ErrInvalidUUID
	}
	id := strings.ReplaceAll(parsed.String(), "-", "")
	if item, ok := s.cached(id); ok {
		return item.png, item.err
	}

	result := s.flight.DoChan(id, func() (any, error) {
		if item, ok := s.cached(id); ok {
			return item.png, item.err
		}
		select {
		case s.slots <- struct{}{}:
			defer func() { <-s.slots }()
		default:
			return nil, errBusy
		}
		// A caller leaving does not cancel a fetch shared by other callers.
		fetchCtx, cancel := context.WithTimeout(context.Background(), fetchTimeout)
		defer cancel()
		data, err := s.fetch(fetchCtx, id)
		ttl := SuccessTTL
		if errors.Is(err, ErrNoSkin) {
			ttl = MissingTTL
		} else if err != nil {
			ttl = upstreamTTL
		}
		s.remember(cachedAvatar{id: id, png: data, err: err, expires: time.Now().Add(ttl)})
		return data, err
	})
	select {
	case <-ctx.Done():
		return nil, ctx.Err()
	case res := <-result:
		if res.Err != nil {
			return nil, res.Err
		}
		return res.Val.([]byte), nil
	}
}

func (s *Service) cached(id string) (cachedAvatar, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	elem := s.cache[id]
	if elem == nil {
		return cachedAvatar{}, false
	}
	item := elem.Value.(cachedAvatar)
	if !time.Now().Before(item.expires) {
		delete(s.cache, id)
		s.lru.Remove(elem)
		return cachedAvatar{}, false
	}
	s.lru.MoveToFront(elem)
	return item, true
}

func (s *Service) remember(item cachedAvatar) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if len(s.cache) >= cacheSize {
		oldest := s.lru.Back()
		delete(s.cache, oldest.Value.(cachedAvatar).id)
		s.lru.Remove(oldest)
	}
	s.cache[item.id] = s.lru.PushFront(item)
}

func (s *Service) fetch(ctx context.Context, id string) ([]byte, error) {
	profile, err := s.get(ctx, profileURL+id, 64<<10)
	if err != nil {
		return nil, fmt.Errorf("Mojang profile: %w", err)
	}
	skinURL, err := skinURLFromProfile(profile)
	if err != nil {
		return nil, err
	}
	skin, err := s.get(ctx, skinURL, maxSkinBytes)
	if err != nil {
		return nil, fmt.Errorf("Mojang skin: %w", err)
	}
	return render(skin)
}

func (s *Service) get(ctx context.Context, address string, limit int64) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, address, nil)
	if err != nil {
		return nil, err
	}
	resp, err := s.client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	switch resp.StatusCode {
	case http.StatusOK:
	case http.StatusNoContent, http.StatusNotFound:
		return nil, ErrNoSkin
	default:
		return nil, fmt.Errorf("unexpected status %d", resp.StatusCode)
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, limit+1))
	if err != nil {
		return nil, err
	}
	if int64(len(data)) > limit {
		return nil, errors.New("Mojang response exceeds size limit")
	}
	return data, nil
}

func skinURLFromProfile(data []byte) (string, error) {
	var profile struct {
		Properties []struct {
			Name  string
			Value string
		}
	}
	if err := json.Unmarshal(data, &profile); err != nil {
		return "", fmt.Errorf("decode Mojang profile: %w", err)
	}
	for _, property := range profile.Properties {
		if property.Name != "textures" {
			continue
		}
		decoded, err := base64.StdEncoding.DecodeString(property.Value)
		if err != nil {
			return "", fmt.Errorf("decode Mojang textures: %w", err)
		}
		var value struct {
			Textures struct {
				Skin struct{ URL string }
			}
		}
		if err := json.Unmarshal(decoded, &value); err != nil {
			return "", fmt.Errorf("decode Mojang texture data: %w", err)
		}
		if value.Textures.Skin.URL == "" {
			return "", ErrNoSkin
		}
		u, err := url.Parse(value.Textures.Skin.URL)
		if err != nil || u.Host != textureHost || u.User != nil ||
			(u.Scheme != "http" && u.Scheme != "https") || u.RawQuery != "" ||
			u.Fragment != "" || !strings.HasPrefix(u.Path, "/texture/") {
			return "", errors.New("unexpected Mojang texture URL")
		}
		u.Scheme = "https"
		return u.String(), nil
	}
	return "", ErrNoSkin
}

func render(data []byte) ([]byte, error) {
	cfg, err := png.DecodeConfig(bytes.NewReader(data))
	if err != nil {
		return nil, fmt.Errorf("read skin dimensions: %w", err)
	}
	if cfg.Width != 64 || (cfg.Height != 32 && cfg.Height != 64) {
		return nil, fmt.Errorf("unsupported skin dimensions %dx%d", cfg.Width, cfg.Height)
	}
	skin, err := png.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, fmt.Errorf("decode skin PNG: %w", err)
	}
	head := image.NewNRGBA(image.Rect(0, 0, 8, 8))
	draw.Draw(head, head.Bounds(), skin, image.Pt(8, 8), draw.Src)
	// Minecraft treats a fully opaque legacy hat region as unused.
	if cfg.Height == 64 || !opaqueLegacyHat(skin) {
		draw.Draw(head, head.Bounds(), skin, image.Pt(40, 8), draw.Over)
	}
	var encoded bytes.Buffer
	if err := png.Encode(&encoded, head); err != nil {
		return nil, err
	}
	return encoded.Bytes(), nil
}

func opaqueLegacyHat(skin image.Image) bool {
	for y := 0; y < 32; y++ {
		for x := 32; x < 64; x++ {
			_, _, _, alpha := skin.At(x, y).RGBA()
			if alpha < 0x8000 {
				return false
			}
		}
	}
	return true
}
