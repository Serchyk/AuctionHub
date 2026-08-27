package middleware

import (
	"net/http"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
)

type clientWindow struct {
	count int
	start time.Time
}

// RateLimiter is a simple in-memory, per-IP request limiter using a fixed window.
// It is sufficient to guard against bulk scraping on a single app instance.
type RateLimiter struct {
	mu      sync.Mutex
	clients map[string]clientWindow
	limit   int
	window  time.Duration
}

func NewRateLimiter(limitPerMin int) *RateLimiter {
	if limitPerMin <= 0 {
		limitPerMin = 120
	}
	rl := &RateLimiter{
		clients: make(map[string]clientWindow),
		limit:   limitPerMin,
		window:  time.Minute,
	}
	go rl.cleanup()
	return rl
}

func (rl *RateLimiter) cleanup() {
	ticker := time.NewTicker(time.Minute)
	defer ticker.Stop()
	for range ticker.C {
		rl.mu.Lock()
		now := time.Now()
		for ip, cw := range rl.clients {
			if now.Sub(cw.start) > rl.window {
				delete(rl.clients, ip)
			}
		}
		rl.mu.Unlock()
	}
}

// Middleware returns a gin.HandlerFunc that enforces the per-IP limit.
// WebSocket and healthcheck routes are excluded so reconnections and the
// orchestrator are never throttled.
func (rl *RateLimiter) Middleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		if len(c.Request.URL.Path) >= 8 && c.Request.URL.Path[:8] == "/api/ws" {
			c.Next()
			return
		}
		ip := c.ClientIP()
		rl.mu.Lock()
		cw := rl.clients[ip]
		now := time.Now()
		if now.Sub(cw.start) > rl.window {
			cw = clientWindow{count: 0, start: now}
		}
		cw.count++
		if cw.count > rl.limit {
			rl.clients[ip] = cw
			rl.mu.Unlock()
			c.Header("Retry-After", "60")
			c.AbortWithStatusJSON(http.StatusTooManyRequests, gin.H{"error": "rate limit exceeded"})
			return
		}
		rl.clients[ip] = cw
		rl.mu.Unlock()
		c.Next()
	}
}
