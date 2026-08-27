package handler

import (
	"encoding/json"
	"net/http"

	"auctionhub/internal/repository"
	"auctionhub/internal/ws"

	"github.com/gin-gonic/gin"
	"github.com/gorilla/websocket"
)

var upgrader = websocket.Upgrader{
	CheckOrigin: func(r *http.Request) bool { return true },
}

// WS godoc
// @Summary Live lot updates (WebSocket)
// @Tags lots
// @Param id path int64 true "Lot ID"
// @Success 101 {string} string "WebSocket upgrade"
// @Router /ws/lot/{id} [get]
// WS opens a WebSocket for a lot. On connect the client immediately receives
// the current price and status, then the server pushes price_update / lot_sold.
func (h *LotHandler) WS(c *gin.Context) {
	id, ok := parseID(c)
	if !ok {
		return
	}
	ctx := c.Request.Context()

	conn, err := upgrader.Upgrade(c.Writer, c.Request, nil)
	if err != nil {
		return
	}

	hub := h.manager.GetOrCreate(id)
	client := ws.NewClient(hub, conn)
	hub.Register(client)

	if lot, err := repository.GetLotByID(ctx, h.pool, id); err == nil {
		b, _ := json.Marshal(map[string]any{
			"event":     "price_update",
			"new_price": lot.CurrentPrice,
			"status":    lot.Status,
		})
		client.Send(b)
	}

	go client.WritePump()
	go client.ReadPump()
}
