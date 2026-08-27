package handler

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"mime/multipart"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"time"

	"auctionhub/internal/config"
	"auctionhub/internal/middleware"
	"auctionhub/internal/repository"
	"auctionhub/internal/service"
	"auctionhub/internal/ws"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type LotHandler struct {
	pool     *pgxpool.Pool
	cfg      *config.Config
	manager  *ws.Manager
	purchase *service.PurchaseService
}

func NewLotHandler(pool *pgxpool.Pool, cfg *config.Config, manager *ws.Manager, purchase *service.PurchaseService) *LotHandler {
	return &LotHandler{pool: pool, cfg: cfg, manager: manager, purchase: purchase}
}

func parseID(c *gin.Context) (int64, bool) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid id"})
		return 0, false
	}
	return id, true
}

// Create godoc
// @Summary Create a new lot
// @Tags lots
// @Accept multipart/form-data
// @Produce json
// @Security BearerAuth
// @Param lot formData string true "Lot metadata JSON (title, description, base_price, auction_type, floor_price, duration_minutes)"
// @Param images formData file false "Images (jpg/png/webp, up to 10)"
// @Success 201 {object} models.Lot
// @Failure 400 {object} map[string]string
// @Failure 401 {object} map[string]string
// @Router /lots [post]
func (h *LotHandler) Create(c *gin.Context) {
	userID, _ := c.Get(string(middleware.UserIDKey))

	lotJSON := c.PostForm("lot")
	if lotJSON == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "field 'lot' (JSON) is required"})
		return
	}
	var meta struct {
		Title           string  `json:"title"`
		Description     string  `json:"description"`
		BasePrice       float64 `json:"base_price"`
		AuctionType     string  `json:"auction_type"`
		FloorPrice      float64 `json:"floor_price"`
		DurationMinutes int     `json:"duration_minutes"`
	}
	if err := json.Unmarshal([]byte(lotJSON), &meta); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid lot JSON"})
		return
	}
	if len(meta.Title) < 1 || len(meta.Title) > 200 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "title must be 1..200 characters"})
		return
	}
	if meta.BasePrice <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "base_price must be positive"})
		return
	}

	auctionType := meta.AuctionType
	if auctionType != "dutch" && auctionType != "english" {
		auctionType = "fixed"
	}
	var floorPrice float64
	var durationMinutes int
	var endTime *time.Time
	switch auctionType {
	case "dutch":
		if meta.FloorPrice <= 0 || meta.FloorPrice >= meta.BasePrice {
			c.JSON(http.StatusBadRequest, gin.H{"error": "floor_price must be between 0 and base_price"})
			return
		}
		if meta.DurationMinutes <= 0 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "duration_minutes must be positive for dutch auction"})
			return
		}
		floorPrice = meta.FloorPrice
		durationMinutes = meta.DurationMinutes
		t := time.Now().Add(time.Duration(durationMinutes) * time.Minute)
		endTime = &t
	case "english":
		if meta.DurationMinutes <= 0 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "duration_minutes must be positive for english auction"})
			return
		}
		durationMinutes = meta.DurationMinutes
		t := time.Now().Add(time.Duration(durationMinutes) * time.Minute)
		endTime = &t
	}

	form, err := c.MultipartForm()
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "multipart form required"})
		return
	}
	files := form.File["images"]
	if len(files) > 5 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "maximum 5 images"})
		return
	}
	const maxImageBytes = 5 << 20 // 5 MiB
	for _, fh := range files {
		if fh.Size > maxImageBytes {
			c.JSON(http.StatusBadRequest, gin.H{"error": "each image must be <= 5 MiB"})
			return
		}
		if fh.Header.Get("Content-Type") == "" || len(fh.Header.Get("Content-Type")) < 6 ||
			fh.Header.Get("Content-Type")[:6] != "image/" {
			c.JSON(http.StatusBadRequest, gin.H{"error": "only image files are allowed"})
			return
		}
	}

	ctx := c.Request.Context()
	tx, err := h.pool.Begin(ctx)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
		return
	}
	defer tx.Rollback(ctx)

	lotID, err := repository.CreateLotTx(ctx, tx, userID.(int64), meta.Title, meta.Description, meta.BasePrice, auctionType, floorPrice, durationMinutes, endTime)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "cannot create lot"})
		return
	}

	for i, fh := range files {
		src, err := fh.Open()
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "cannot read file"})
			return
		}
		ext := filepath.Ext(fh.Filename)
		name := fmt.Sprintf("%d_%d%s", lotID, i, ext)
		rel := "/static/lots/" + name
		dstPath := filepath.Join(h.cfg.StaticDir, "lots", name)
		dst, err := os.Create(dstPath)
		if err != nil {
			src.Close()
			c.JSON(http.StatusInternalServerError, gin.H{"error": "cannot save file"})
			return
		}
		if _, err := io.Copy(dst, src); err != nil {
			src.Close()
			dst.Close()
			c.JSON(http.StatusInternalServerError, gin.H{"error": "cannot save file"})
			return
		}
		src.Close()
		dst.Close()

		if err := repository.InsertImageTx(ctx, tx, lotID, rel, i == 0); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "cannot save image ref"})
			return
		}
	}

	// Event sourcing: record the starting price as the first price event.
	if err := repository.InsertPriceEventTx(ctx, tx, lotID, meta.BasePrice, "create"); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
		return
	}

	if err := tx.Commit(ctx); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
		return
	}

	c.JSON(http.StatusCreated, gin.H{"id": lotID, "status": "active"})
}

// Get godoc
// @Summary Get a lot by ID
// @Tags lots
// @Produce json
// @Param id path int64 true "Lot ID"
// @Success 200 {object} models.Lot
// @Failure 404 {object} map[string]string
// @Router /lots/{id} [get]
func (h *LotHandler) Get(c *gin.Context) {
	id, ok := parseID(c)
	if !ok {
		return
	}
	lot, err := repository.GetLotByID(c.Request.Context(), h.pool, id)
	if err != nil {
		if err == pgx.ErrNoRows {
			c.JSON(http.StatusNotFound, gin.H{"error": "lot not found"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
		return
	}
	c.JSON(http.StatusOK, lot)
}

// List godoc
// @Summary List lots with filters
// @Tags lots
// @Produce json
// @Param search query string false "Search by title"
// @Param status query string false "Filter by status (active/sold/expired/canceled)"
// @Param auction_type query string false "Filter by auction type (fixed/dutch/english)"
// @Param owner query int64 false "Filter by owner user ID"
// @Param buyer query int64 false "Filter by buyer user ID"
// @Param page query int false "Page number (1-based)"
// @Param limit query int false "Items per page"
// @Success 200 {object} map[string]interface{}
// @Router /lots [get]
func (h *LotHandler) List(c *gin.Context) {
	search := c.Query("search")
	status := c.Query("status")
	auctionType := c.Query("auction_type")
	owner, _ := strconv.ParseInt(c.Query("owner"), 10, 64)
	buyer, _ := strconv.ParseInt(c.Query("buyer"), 10, 64)
	page, _ := strconv.Atoi(c.DefaultQuery("page", "1"))
	limit, _ := strconv.Atoi(c.DefaultQuery("limit", "20"))

	// Viewing purchased lots is restricted to the buyer themselves (or a moderator).
	if buyer > 0 {
		uid, ok := c.Get(string(middleware.UserIDKey))
		role, _ := c.Get(string(middleware.RoleKey))
		if !ok || uid == nil {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "unauthorized"})
			return
		}
		if role != "moderator" && uid.(int64) != buyer {
			c.JSON(http.StatusForbidden, gin.H{"error": "forbidden"})
			return
		}
	}

	lots, total, err := repository.ListLots(c.Request.Context(), h.pool, search, status, auctionType, owner, buyer, page, limit)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"lots":  lots,
		"total": total,
		"page":  page,
		"limit": limit,
	})
}

// Delete godoc
// @Summary Delete a lot
// @Tags lots
// @Produce json
// @Security BearerAuth
// @Param id path int64 true "Lot ID"
// @Success 200 {object} map[string]string
// @Failure 401 {object} map[string]string
// @Failure 403 {object} map[string]string
// @Failure 404 {object} map[string]string
// @Router /lots/{id} [delete]
func (h *LotHandler) Delete(c *gin.Context) {
	id, ok := parseID(c)
	if !ok {
		return
	}
	uid, _ := c.Get(string(middleware.UserIDKey))
	role, _ := c.Get(string(middleware.RoleKey))

	lot, err := repository.GetLotByID(c.Request.Context(), h.pool, id)
	if err != nil {
		if err == pgx.ErrNoRows {
			c.JSON(http.StatusNotFound, gin.H{"error": "lot not found"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
		return
	}
	if lot.OwnerID != uid.(int64) && role.(string) != "moderator" {
		c.JSON(http.StatusForbidden, gin.H{"error": "forbidden"})
		return
	}
	ctx := c.Request.Context()
	tx, err := h.pool.Begin(ctx)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
		return
	}
	defer tx.Rollback(ctx)

	if err := repository.SetLotStatus(ctx, tx, id, "canceled"); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
		return
	}
	// Release the reserved funds of every participant in the canceled lot.
	if err := repository.ReleaseLotReservationsTx(ctx, tx, id); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
		return
	}
	if err := tx.Commit(ctx); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"status": "canceled"})
}

// Update godoc
// @Summary Update a lot
// @Tags lots
// @Accept multipart/form-data
// @Produce json
// @Security BearerAuth
// @Param id path int64 true "Lot ID"
// @Param lot formData string false "Lot metadata JSON (title, description, base_price)"
// @Param remove_images formData string false "JSON array of image paths to remove"
// @Param images formData file false "New images (jpg/png/webp, up to 10)"
// @Success 200 {object} models.Lot
// @Failure 400 {object} map[string]string
// @Failure 401 {object} map[string]string
// @Failure 403 {object} map[string]string
// @Router /lots/{id} [put]
func (h *LotHandler) Update(c *gin.Context) {
	id, ok := parseID(c)
	if !ok {
		return
	}
	uid, _ := c.Get(string(middleware.UserIDKey))
	role, _ := c.Get(string(middleware.RoleKey))

	var body struct {
		Title        string   `json:"title"`
		Description  string   `json:"description"`
		BasePrice    float64  `json:"base_price"`
		RemoveImages []string `json:"remove_images"`
	}

	var newFiles []*multipart.FileHeader
	if form, ferr := c.MultipartForm(); ferr == nil {
		if lotJSON := c.PostForm("lot"); lotJSON != "" {
			_ = json.Unmarshal([]byte(lotJSON), &body)
		}
		newFiles = form.File["images"]
	} else {
		if err := c.ShouldBindJSON(&body); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid JSON"})
			return
		}
	}

	if len(body.Title) < 1 || len(body.Title) > 200 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "title must be 1..200 characters"})
		return
	}
	if body.BasePrice <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "base_price must be positive"})
		return
	}

	const maxImageBytes = 5 << 20
	if len(newFiles) > 5 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "maximum 5 images per lot"})
		return
	}
	for _, fh := range newFiles {
		if fh.Size > maxImageBytes {
			c.JSON(http.StatusBadRequest, gin.H{"error": "each image must be <= 5MB"})
			return
		}
		if ct := fh.Header.Get("Content-Type"); len(ct) < 6 || ct[:6] != "image/" {
			c.JSON(http.StatusBadRequest, gin.H{"error": "only image files allowed"})
			return
		}
	}

	ctx := c.Request.Context()
	tx, err := h.pool.Begin(ctx)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
		return
	}
	defer tx.Rollback(ctx)

	lot, err := repository.GetLotByID(ctx, tx, id)
	if err != nil {
		if err == pgx.ErrNoRows {
			c.JSON(http.StatusNotFound, gin.H{"error": "lot not found"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
		return
	}
	if lot.OwnerID != uid.(int64) && role.(string) != "moderator" {
		c.JSON(http.StatusForbidden, gin.H{"error": "forbidden"})
		return
	}
	if lot.Status != "active" {
		c.JSON(http.StatusConflict, gin.H{"error": "only active lots can be edited"})
		return
	}

	// Once a lot has bids, its price can no longer be changed.
	if body.BasePrice != lot.BasePrice {
		n, berr := repository.CountBidsByLot(ctx, tx, id)
		if berr != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
			return
		}
		if n > 0 {
			c.JSON(http.StatusConflict, gin.H{"error": "cannot edit lot price after a bid is placed"})
			return
		}
	}

	for _, p := range body.RemoveImages {
		if p == "" {
			continue
		}
		if err := repository.DeleteImageByPathTx(ctx, tx, id, p); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
			return
		}
		_ = os.Remove(filepath.Join(h.cfg.StaticDir, "lots", filepath.Base(p)))
	}

	remaining, err := repository.CountImagesTx(ctx, tx, id)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
		return
	}
	if remaining+len(newFiles) > 5 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "maximum 5 images per lot"})
		return
	}

	for _, fh := range newFiles {
		src, err := fh.Open()
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
			return
		}
		ext := filepath.Ext(fh.Filename)
		rel := fmt.Sprintf("/static/lots/%d_%d%s", id, time.Now().UnixNano(), ext)
		dstPath := filepath.Join(h.cfg.StaticDir, "lots", filepath.Base(rel))
		dst, err := os.Create(dstPath)
		if err != nil {
			src.Close()
			c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
			return
		}
		if _, err := io.Copy(dst, src); err != nil {
			src.Close()
			dst.Close()
			c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
			return
		}
		src.Close()
		dst.Close()
		if err := repository.InsertImageTx(ctx, tx, id, rel, false); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
			return
		}
	}

	newCur := lot.CurrentPrice
	if body.BasePrice != lot.BasePrice {
		newCur = body.BasePrice
	}

	if err := repository.UpdateLotTx(ctx, tx, id, body.Title, body.Description, body.BasePrice, newCur); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
		return
	}
	if newCur != lot.CurrentPrice {
		if err := repository.InsertPriceEventTx(ctx, tx, id, newCur, "update"); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
			return
		}
	}

	if err := tx.Commit(ctx); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
		return
	}

	h.manager.Update(id, newCur, "active")

	updated, err := repository.GetLotByID(c.Request.Context(), h.pool, id)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
		return
	}
	c.JSON(http.StatusOK, updated)
}

// Buy godoc
// @Summary Buy a lot now (fixed / purchasable lots)
// @Tags lots
// @Produce json
// @Security BearerAuth
// @Param id path int64 true "Lot ID"
// @Param Idempotency-Key header string false "Idempotency-Key to deduplicate retries"
// @Success 200 {object} map[string]interface{}
// @Failure 400 {object} map[string]string
// @Failure 401 {object} map[string]string
// @Failure 402 {object} map[string]string
// @Failure 404 {object} map[string]string
// @Router /lots/{id}/buy [post]
func (h *LotHandler) Buy(c *gin.Context) {
	id, ok := parseID(c)
	if !ok {
		return
	}
	uid, _ := c.Get(string(middleware.UserIDKey))
	idemKey := c.GetHeader("Idempotency-Key")

	lot, err := repository.GetLotByID(c.Request.Context(), h.pool, id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			c.JSON(http.StatusNotFound, gin.H{"error": "lot not found"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
		return
	}
	if lot.AuctionType == "english" {
		c.JSON(http.StatusConflict, gin.H{"error": "this is an english auction; place a bid instead of buying"})
		return
	}

	res, processed, err := h.purchase.Buy(c.Request.Context(), id, uid.(int64), idemKey)
	if err != nil {
		switch err.Error() {
		case "lot not found":
			c.JSON(http.StatusNotFound, gin.H{"error": err.Error()})
		case "lot is not available for purchase", "lot price is invalid":
			c.JSON(http.StatusConflict, gin.H{"error": err.Error()})
		case "insufficient balance", "insufficient available balance":
			c.JSON(http.StatusPaymentRequired, gin.H{"error": err.Error()})
		default:
			c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
		}
		return
	}

	h.manager.Sold(id)
	status := http.StatusOK
	if processed {
		status = http.StatusOK
	}
	c.JSON(status, res)
}

// bidIncrement is the minimum step for an English auction bid (5% of start price, minimum 1).
func bidIncrement(basePrice float64) float64 {
	inc := basePrice * 0.05
	if inc < 1 {
		inc = 1
	}
	return math.Round(inc*100) / 100
}

// Bid godoc
// @Summary Place a bid on an auction lot
// @Tags lots
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param id path int64 true "Lot ID"
// @Param request body bidRequest true "Bid payload"
// @Success 200 {object} map[string]interface{}
// @Failure 400 {object} map[string]string
// @Failure 401 {object} map[string]string
// @Failure 404 {object} map[string]string
// @Router /lots/{id}/bid [post]
func (h *LotHandler) Bid(c *gin.Context) {
	id, ok := parseID(c)
	if !ok {
		return
	}
	uid, _ := c.Get(string(middleware.UserIDKey))

	var body struct {
		Amount float64 `json:"amount"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid JSON"})
		return
	}
	if body.Amount <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "amount must be positive"})
		return
	}

	ctx := c.Request.Context()
	lot, err := repository.GetLotByID(ctx, h.pool, id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			c.JSON(http.StatusNotFound, gin.H{"error": "lot not found"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
		return
	}
	if lot.AuctionType != "english" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "lot is not an english auction"})
		return
	}
	if lot.Status != "active" {
		c.JSON(http.StatusConflict, gin.H{"error": "lot is not available for bidding"})
		return
	}
	if lot.OwnerID == uid.(int64) {
		c.JSON(http.StatusForbidden, gin.H{"error": "cannot bid on your own lot"})
		return
	}
	if lot.EndTime != nil && time.Now().After(*lot.EndTime) {
		c.JSON(http.StatusConflict, gin.H{"error": "auction has ended"})
		return
	}

	tx, err := h.pool.Begin(ctx)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
		return
	}
	defer tx.Rollback(ctx)

	// Highest bid at the moment the transaction starts.
	prevAmount, prevUser, prevFound, err := repository.GetHighestBid(ctx, tx, id)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
		return
	}
	minNext := lot.BasePrice
	if prevFound {
		minNext = prevAmount + bidIncrement(lot.BasePrice)
	}
	if body.Amount < minNext-1e-9 {
		c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("bid too low: minimum is %.2f", minNext)})
		return
	}

	// Lock the bidding user's row and reserve the bid amount.
	bidder, err := repository.LockUserTx(ctx, tx, uid.(int64))
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
		return
	}
	ownRelease := 0.0
	if prevFound && prevUser == uid.(int64) {
		ownRelease = prevAmount
	}
	// Spendable = balance - reserved (+ the user's own previous bid being released).
	spendable := bidder.Balance - bidder.Reserved + ownRelease
	if spendable < body.Amount-1e-9 {
		c.JSON(http.StatusPaymentRequired, gin.H{"error": "insufficient available balance"})
		return
	}
	if err := repository.AdjustReserved(ctx, tx, bidder.ID, body.Amount-ownRelease); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
		return
	}
	// The previous leader (a different user) loses the lead — release their reservation.
	if prevFound && prevUser != uid.(int64) {
		if err := repository.AdjustReserved(ctx, tx, prevUser, -prevAmount); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
			return
		}
	}

	if err := repository.InsertBidTx(ctx, tx, id, uid.(int64), body.Amount); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
		return
	}
	if err := repository.UpdatePriceTx(ctx, tx, id, body.Amount); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
		return
	}
	if err := repository.InsertPriceEventTx(ctx, tx, id, body.Amount, "bid"); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
		return
	}
	if err := tx.Commit(ctx); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
		return
	}

	newReserved := bidder.Reserved + body.Amount - ownRelease
	h.manager.Price(id, body.Amount)
	b, _ := json.Marshal(map[string]any{"event": "bid_placed", "amount": body.Amount, "new_price": body.Amount})
	h.manager.Broadcast(id, b)

	c.JSON(http.StatusOK, gin.H{"current_price": body.Amount, "balance": bidder.Balance, "reserved": newReserved})
}

// Bids godoc
// @Summary List bids for a lot
// @Tags lots
// @Produce json
// @Param id path int64 true "Lot ID"
// @Success 200 {object} []models.Bid
// @Failure 404 {object} map[string]string
// @Router /lots/{id}/bids [get]
func (h *LotHandler) Bids(c *gin.Context) {
	id, ok := parseID(c)
	if !ok {
		return
	}
	bids, err := repository.GetBidsByLot(c.Request.Context(), h.pool, id)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
		return
	}
	c.JSON(http.StatusOK, bids)
}

// MyBids godoc
// @Summary List the current user's bids
// @Tags lots
// @Produce json
// @Security BearerAuth
// @Success 200 {object} map[string]interface{}
// @Failure 401 {object} map[string]string
// @Router /me/bids [get]
func (h *LotHandler) MyBids(c *gin.Context) {
	uid, _ := c.Get(string(middleware.UserIDKey))
	page, _ := strconv.Atoi(c.DefaultQuery("page", "1"))
	limit, _ := strconv.Atoi(c.DefaultQuery("limit", "50"))
	if page < 1 {
		page = 1
	}
	bids, err := repository.ListUserBids(c.Request.Context(), h.pool, uid.(int64), limit, (page-1)*limit)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"bids": bids})
}

// Transactions godoc
// @Summary List the current user's balance transactions
// @Tags lots
// @Produce json
// @Security BearerAuth
// @Success 200 {object} map[string]interface{}
// @Failure 401 {object} map[string]string
// @Router /me/transactions [get]
func (h *LotHandler) Transactions(c *gin.Context) {
	uid, _ := c.Get(string(middleware.UserIDKey))
	page, _ := strconv.Atoi(c.DefaultQuery("page", "1"))
	limit, _ := strconv.Atoi(c.DefaultQuery("limit", "50"))
	if page < 1 {
		page = 1
	}
	txns, err := repository.ListBalanceHistory(c.Request.Context(), h.pool, uid.(int64), limit, (page-1)*limit)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"transactions": txns})
}
