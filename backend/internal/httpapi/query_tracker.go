package httpapi

import (
	"context"
	"sync"
)

type queryTracker struct {
	mu     sync.Mutex
	active map[string]*queryHandle
}

type queryHandle struct{ cancel context.CancelFunc }

// begin 取消旧请求。清理时按指针识别本次请求，避免误删后来登记的查询。
func (q *queryTracker) begin(id string, parent context.Context) (context.Context, func()) {
	ctx, cancel := context.WithCancel(parent)
	current := &queryHandle{cancel}
	q.mu.Lock()
	if q.active == nil {
		q.active = make(map[string]*queryHandle)
	}
	if prev := q.active[id]; prev != nil {
		prev.cancel()
	}
	q.active[id] = current
	q.mu.Unlock()
	return ctx, func() {
		cancel()
		q.mu.Lock()
		defer q.mu.Unlock()
		if q.active[id] == current {
			delete(q.active, id)
		}
	}
}
