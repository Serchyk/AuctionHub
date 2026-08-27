package handler

import (
	"net/http"
	"regexp"
	"strings"
	"time"
	"unicode"

	"auctionhub/internal/config"
	"auctionhub/internal/middleware"
	"auctionhub/internal/models"
	"auctionhub/internal/repository"
	"auctionhub/internal/utils"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
)

var emailRegex = regexp.MustCompile(`^[^@\s]+@[^@\s]+\.[^@\s]+$`)
var tgHandleRegex = regexp.MustCompile(`^[a-zA-Z][a-zA-Z0-9_]{4,31}$`)

// validPassword requires at least 8 characters, with at least one letter and one digit.
func validPassword(pw string) bool {
	if len(pw) < 8 {
		return false
	}
	hasLetter, hasDigit := false, false
	for _, c := range pw {
		switch {
		case unicode.IsLetter(c):
			hasLetter = true
		case unicode.IsDigit(c):
			hasDigit = true
		}
	}
	return hasLetter && hasDigit
}

type AuthHandler struct {
	pool *pgxpool.Pool
	cfg  *config.Config
}

func NewAuthHandler(pool *pgxpool.Pool, cfg *config.Config) *AuthHandler {
	return &AuthHandler{pool: pool, cfg: cfg}
}

// Register godoc
// @Summary Register a new account
// @Tags auth
// @Accept json
// @Produce json
// @Param request body authRequest true "Registration payload"
// @Success 201 {object} map[string]interface{}
// @Failure 400 {object} map[string]string
// @Failure 409 {object} map[string]string
// @Router /auth/register [post]
func (h *AuthHandler) Register(c *gin.Context) {
	var req struct {
		Email    string `json:"email"`
		Password string `json:"password"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid request"})
		return
	}
	if !emailRegex.MatchString(req.Email) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid email"})
		return
	}
	if !validPassword(req.Password) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "password must be at least 8 characters and contain a letter and a digit"})
		return
	}

	hash, err := utils.HashPassword(req.Password)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
		return
	}

	user, err := repository.CreateUser(c.Request.Context(), h.pool, req.Email, string(hash), "user")
	if err != nil {
		c.JSON(http.StatusConflict, gin.H{"error": "email already registered"})
		return
	}

	access, refresh, err := h.issueTokens(c, user)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
		return
	}
	c.JSON(http.StatusCreated, gin.H{"token": access, "refresh_token": refresh, "user": user})
}

// Login godoc
// @Summary Log in and obtain tokens
// @Tags auth
// @Accept json
// @Produce json
// @Param request body authRequest true "Login payload"
// @Success 200 {object} map[string]interface{}
// @Failure 400 {object} map[string]string
// @Failure 401 {object} map[string]string
// @Router /auth/login [post]
func (h *AuthHandler) Login(c *gin.Context) {
	var req struct {
		Email    string `json:"email"`
		Password string `json:"password"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid request"})
		return
	}

	user, err := repository.GetUserByEmail(c.Request.Context(), h.pool, req.Email)
	if err != nil || !utils.CheckPassword(user.PasswordHash, req.Password) {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "invalid credentials"})
		return
	}

	access, refresh, err := h.issueTokens(c, user)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"token": access, "refresh_token": refresh, "user": user})
}

// issueTokens issues a short-lived JWT access token and a long-lived
// refresh token (we store only its hash in the database).
func (h *AuthHandler) issueTokens(c *gin.Context, user *models.User) (string, string, error) {
	access, err := utils.GenerateToken(h.cfg.JWTSecret, user.ID, user.Role, h.cfg.AccessTokenExpiry)
	if err != nil {
		return "", "", err
	}
	raw, err := utils.GenerateRefreshToken()
	if err != nil {
		return "", "", err
	}
	expiresAt := time.Now().Add(h.cfg.RefreshTokenExpiry)
	if err := repository.CreateRefreshToken(c.Request.Context(), h.pool, user.ID, utils.HashToken(raw), expiresAt); err != nil {
		return "", "", err
	}
	return access, raw, nil
}

// Refresh swaps a refresh token for a new access+refresh pair (rotation).
// Refresh godoc
// @Summary Exchange a refresh token for a new access token
// @Tags auth
// @Accept json
// @Produce json
// @Param request body refreshRequest true "Refresh payload"
// @Success 200 {object} map[string]interface{}
// @Failure 401 {object} map[string]string
// @Router /auth/refresh [post]
func (h *AuthHandler) Refresh(c *gin.Context) {
	var req struct {
		RefreshToken string `json:"refresh_token"`
	}
	if err := c.ShouldBindJSON(&req); err != nil || req.RefreshToken == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "refresh token required"})
		return
	}
	userID, err := repository.GetRefreshUserID(c.Request.Context(), h.pool, utils.HashToken(req.RefreshToken))
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "invalid refresh token"})
		return
	}
	// Revoke the old token and issue a fresh pair (rotation).
	_ = repository.DeleteRefreshToken(c.Request.Context(), h.pool, utils.HashToken(req.RefreshToken))
	user, err := repository.GetUserByID(c.Request.Context(), h.pool, userID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
		return
	}
	access, refresh, err := h.issueTokens(c, user)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"token": access, "refresh_token": refresh})
}

// Logout godoc
// @Summary Revoke a refresh token
// @Tags auth
// @Accept json
// @Produce json
// @Param request body refreshRequest true "Refresh payload"
// @Success 200 {object} map[string]string
// @Failure 400 {object} map[string]string
// @Router /auth/logout [post]
func (h *AuthHandler) Logout(c *gin.Context) {
	var req struct {
		RefreshToken string `json:"refresh_token"`
	}
	_ = c.ShouldBindJSON(&req)
	if req.RefreshToken != "" {
		_ = repository.DeleteRefreshToken(c.Request.Context(), h.pool, utils.HashToken(req.RefreshToken))
	}
	c.JSON(http.StatusOK, gin.H{"ok": true})
}

// Me godoc
// @Summary Get the current user profile
// @Tags users
// @Produce json
// @Security BearerAuth
// @Success 200 {object} models.User
// @Failure 401 {object} map[string]string
// @Router /me [get]
func (h *AuthHandler) Me(c *gin.Context) {
	uid, _ := c.Get(string(middleware.UserIDKey))
	user, err := repository.GetUserByID(c.Request.Context(), h.pool, uid.(int64))
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
		return
	}
	c.JSON(http.StatusOK, user)
}

// Deposit godoc
// @Summary Add funds to the balance
// @Tags users
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param request body depositRequest true "Deposit payload"
// @Success 200 {object} map[string]interface{}
// @Failure 400 {object} map[string]string
// @Failure 401 {object} map[string]string
// @Router /me/deposit [post]
func (h *AuthHandler) Deposit(c *gin.Context) {
	uid, _ := c.Get(string(middleware.UserIDKey))
	var req struct {
		Amount float64 `json:"amount"`
	}
	if err := c.ShouldBindJSON(&req); err != nil || req.Amount <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "amount must be positive"})
		return
	}
	if err := repository.AddBalance(c.Request.Context(), h.pool, uid.(int64), req.Amount); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
		return
	}
	user, err := repository.GetUserByID(c.Request.Context(), h.pool, uid.(int64))
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
		return
	}
	// Record the deposit in the balance history; a failure here is non-fatal to the deposit itself.
	_ = repository.InsertBalanceHistoryTx(c.Request.Context(), h.pool, uid.(int64), "deposit", req.Amount, user.Balance, user.Reserved, nil)
	c.JSON(http.StatusOK, gin.H{"balance": user.Balance})
}

// Settings returns the user's stored Telegram handle and whether it is linked.
// Settings godoc
// @Summary Get the current user's settings
// @Tags users
// @Produce json
// @Security BearerAuth
// @Success 200 {object} map[string]interface{}
// @Failure 401 {object} map[string]string
// @Router /me/settings [get]
func (h *AuthHandler) Settings(c *gin.Context) {
	uid, _ := c.Get(string(middleware.UserIDKey))
	telegram, linked, err := repository.GetTelegramStatus(c.Request.Context(), h.pool, uid.(int64))
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"telegram": telegram, "tg_linked": linked})
}

// SaveTelegram stores the user's Telegram handle (the leading '@' is stripped).
// SaveTelegram godoc
// @Summary Save the Telegram handle for the current user
// @Tags users
// @Accept json
// @Produce json
// @Security BearerAuth
// @Param request body saveTelegramRequest true "Telegram payload"
// @Success 200 {object} map[string]interface{}
// @Failure 400 {object} map[string]string
// @Failure 401 {object} map[string]string
// @Router /me/telegram [post]
func (h *AuthHandler) SaveTelegram(c *gin.Context) {
	uid, _ := c.Get(string(middleware.UserIDKey))
	var req struct {
		Telegram string `json:"telegram"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid request"})
		return
	}
	handle := strings.TrimSpace(strings.TrimPrefix(req.Telegram, "@"))
	if handle != "" && !tgHandleRegex.MatchString(handle) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid telegram handle"})
		return
	}
	if err := repository.SaveTelegram(c.Request.Context(), h.pool, uid.(int64), handle); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"ok": true, "telegram": handle})
}

// TelegramLink mints a one-time linking token and returns the t.me deep link.
// TelegramLink godoc
// @Summary Generate a one-time Telegram link token
// @Tags users
// @Produce json
// @Security BearerAuth
// @Success 200 {object} map[string]string
// @Failure 401 {object} map[string]string
// @Router /me/telegram/link [post]
func (h *AuthHandler) TelegramLink(c *gin.Context) {
	uid, _ := c.Get(string(middleware.UserIDKey))
	if h.cfg.TgBotUsername == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "bot not configured"})
		return
	}
	tok, err := repository.CreateTgToken(c.Request.Context(), h.pool, uid.(int64))
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "internal"})
		return
	}
	link := "https://t.me/" + h.cfg.TgBotUsername + "?start=" + tok
	c.JSON(http.StatusOK, gin.H{"bot_link": link})
}

