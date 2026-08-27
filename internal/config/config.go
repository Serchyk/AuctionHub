package config

import (
	"os"
	"strconv"
	"time"
)

type Config struct {
	HTTPAddr        string
	DatabaseURL     string
	JWTSecret       string
	AccessTokenExpiry  time.Duration
	RefreshTokenExpiry time.Duration
	StaticDir       string
	TickInterval    time.Duration
	ShutdownTimeout time.Duration
	RequestTimeout  time.Duration
	RateLimitPerMin int
	TgBotUsername   string
}

func Load() *Config {
	return &Config{
		HTTPAddr:        getEnv("HTTP_ADDR", ":8080"),
		DatabaseURL:     getEnv("DATABASE_URL", "postgres://postgres:postgres@postgres:5432/auctionhub?sslmode=disable"),
		JWTSecret:       getEnv("JWT_SECRET", "dev-secret-change-me"),
		AccessTokenExpiry:  time.Duration(getEnvInt("ACCESS_TOKEN_EXPIRY_MIN", 15)) * time.Minute,
		RefreshTokenExpiry: time.Duration(getEnvInt("REFRESH_TOKEN_EXPIRY_DAYS", 7)) * 24 * time.Hour,
		StaticDir:       getEnv("STATIC_DIR", "./static"),
		TickInterval:    time.Duration(getEnvInt("TICK_INTERVAL_SEC", 10)) * time.Second,
		ShutdownTimeout: time.Duration(getEnvInt("SHUTDOWN_TIMEOUT_SEC", 5)) * time.Second,
		RequestTimeout:  time.Duration(getEnvInt("REQUEST_TIMEOUT_SEC", 10)) * time.Second,
		RateLimitPerMin: getEnvInt("RATE_LIMIT_PER_MIN", 120),
		TgBotUsername:   getEnv("TG_BOT_USERNAME", ""),
	}
}

func getEnv(key, fallback string) string {
	if v, ok := os.LookupEnv(key); ok && v != "" {
		return v
	}
	return fallback
}

func getEnvInt(key string, fallback int) int {
	if v, ok := os.LookupEnv(key); ok && v != "" {
		if n, err := strconv.Atoi(v); err == nil {
			return n
		}
	}
	return fallback
}
