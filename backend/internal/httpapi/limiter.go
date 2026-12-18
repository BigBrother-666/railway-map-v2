package httpapi

import (
	"sync"
	"time"

	"golang.org/x/time/rate"
)

// playerLimits 在请求到达时应用当前速率。购票和寻路各自维护独立的令牌桶。
type playerLimits struct {
	mu        sync.Mutex
	players   map[string]*rate.Limiter
	nextSweep time.Time
}

func (l *playerLimits) allow(id string, limit rate.Limit, burst int) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.players == nil {
		l.players = make(map[string]*rate.Limiter)
	}
	now := time.Now()
	if now.After(l.nextSweep) {
		// 只移除令牌已补满的桶，长冷却时间也不会被提前重置。
		for k, b := range l.players {
			if b.TokensAt(now) >= float64(b.Burst()) {
				delete(l.players, k)
			}
		}
		l.nextSweep = now.Add(5 * time.Minute)
	}
	b := l.players[id]
	if b == nil {
		b = rate.NewLimiter(limit, burst)
		l.players[id] = b
	} else if b.Limit() != limit || b.Burst() != burst {
		b.SetLimitAt(now, limit)
		b.SetBurstAt(now, burst)
	}
	return b.AllowN(now, 1)
}
