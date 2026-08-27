package ws

import (
	"encoding/json"
	"log/slog"
	"sync"

	"github.com/gorilla/websocket"
)

type Client struct {
	hub  *LotHub
	conn *websocket.Conn
	send chan []byte
}

func (c *Client) ReadPump() {
	defer func() {
		c.hub.unregister <- c
		_ = c.conn.Close()
	}()
	for {
		if _, _, err := c.conn.ReadMessage(); err != nil {
			return
		}
	}
}

func (c *Client) WritePump() {
	for msg := range c.send {
		if err := c.conn.WriteMessage(websocket.TextMessage, msg); err != nil {
			return
		}
	}
}

func NewClient(hub *LotHub, conn *websocket.Conn) *Client {
	return &Client{hub: hub, conn: conn, send: make(chan []byte, 32)}
}

func (c *Client) Send(b []byte) {
	select {
	case c.send <- b:
	default:
	}
}

type LotHub struct {
	lotID      int64
	register   chan *Client
	unregister chan *Client
	broadcast  chan []byte
	price      chan float64
	sold       chan struct{}
	shutdown   chan struct{}
	clients    map[*Client]struct{}
	mu         sync.RWMutex
}

func newLotHub(lotID int64) *LotHub {
	return &LotHub{
		lotID:      lotID,
		register:   make(chan *Client),
		unregister: make(chan *Client),
		broadcast:  make(chan []byte, 32),
		price:      make(chan float64, 32),
		sold:       make(chan struct{}, 1),
		shutdown:   make(chan struct{}),
		clients:    make(map[*Client]struct{}),
	}
}

func (h *LotHub) run() {
	for {
		select {
		case c := <-h.register:
			h.mu.Lock()
			h.clients[c] = struct{}{}
			h.mu.Unlock()
		case c := <-h.unregister:
			h.mu.Lock()
			if _, ok := h.clients[c]; ok {
				delete(h.clients, c)
				close(c.send)
			}
			h.mu.Unlock()
		case msg := <-h.broadcast:
			h.mu.RLock()
			for c := range h.clients {
				select {
				case c.send <- msg:
				default:
				}
			}
			h.mu.RUnlock()
		case p := <-h.price:
			b, _ := json.Marshal(map[string]any{"event": "price_update", "new_price": p})
			h.mu.RLock()
			for c := range h.clients {
				select {
				case c.send <- b:
				default:
				}
			}
			h.mu.RUnlock()
		case <-h.sold:
			b, _ := json.Marshal(map[string]any{"event": "lot_sold", "lot_id": h.lotID})
			h.mu.RLock()
			for c := range h.clients {
				select {
				case c.send <- b:
				default:
				}
			}
			h.mu.RUnlock()
		case <-h.shutdown:
			b, _ := json.Marshal(map[string]any{"event": "server_shutdown"})
			h.mu.RLock()
			for c := range h.clients {
				_ = c.conn.WriteMessage(websocket.TextMessage, b)
				_ = c.conn.Close()
			}
			h.mu.RUnlock()
			return
		}
	}
}

func (h *LotHub) Register(c *Client)    { h.register <- c }
func (h *LotHub) Price(p float64)       { h.price <- p }
func (h *LotHub) Sold()                 { h.sold <- struct{}{} }
func (h *LotHub) Broadcast(b []byte)    { h.broadcast <- b }
func (h *LotHub) Shutdown()             { close(h.shutdown) }

type Manager struct {
	mu   sync.RWMutex
	hubs map[int64]*LotHub
}

func NewManager() *Manager {
	return &Manager{hubs: make(map[int64]*LotHub)}
}

func (m *Manager) GetOrCreate(lotID int64) *LotHub {
	m.mu.Lock()
	defer m.mu.Unlock()
	h, ok := m.hubs[lotID]
	if !ok {
		h = newLotHub(lotID)
		m.hubs[lotID] = h
		go h.run()
	}
	return h
}

func (m *Manager) Price(lotID int64, price float64) {
	m.mu.RLock()
	h := m.hubs[lotID]
	m.mu.RUnlock()
	if h != nil {
		h.Price(price)
	}
}

func (m *Manager) Sold(lotID int64) {
	m.mu.RLock()
	h := m.hubs[lotID]
	m.mu.RUnlock()
	if h != nil {
		h.Sold()
	}
}

func (m *Manager) Broadcast(lotID int64, b []byte) {
	m.mu.RLock()
	h := m.hubs[lotID]
	m.mu.RUnlock()
	if h != nil {
		h.Broadcast(b)
	}
}

// Update pushes the latest price and status to subscribers (after a lot edit).
func (m *Manager) Update(lotID int64, price float64, status string) {
	m.mu.RLock()
	h := m.hubs[lotID]
	m.mu.RUnlock()
	if h != nil {
		b, _ := json.Marshal(map[string]any{"event": "price_update", "new_price": price, "status": status})
		h.Broadcast(b)
	}
}

func (m *Manager) ShutdownAll() {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, h := range m.hubs {
		h.Shutdown()
	}
	slog.Info("websocket hubs shutdown")
}
