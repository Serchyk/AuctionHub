// @title AuctionHub API
// @version 1.0
// @description Online auction platform API: authentication, lots, bidding, balance and Telegram integration.
// @BasePath /api
// @securityDefinitions.apikey BearerAuth
// @in header
// @name Authorization
package main

import (
	"context"
	"log"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	_ "github.com/joho/godotenv/autoload"

	"auctionhub/internal/config"
	"auctionhub/internal/db"
	"auctionhub/internal/handler"
	"auctionhub/internal/middleware"
	"auctionhub/internal/service"
	"auctionhub/internal/ws"

	"github.com/gin-gonic/gin"
	ginSwagger "github.com/swaggo/gin-swagger"
	swaggerFiles "github.com/swaggo/files"
	_ "auctionhub/docs"
)

func main() {
	cfg := config.Load()
	slog.SetDefault(slog.New(slog.NewTextHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo})))

	if err := os.MkdirAll(cfg.StaticDir+"/lots", 0o755); err != nil {
		log.Fatalf("cannot create static dir: %v", err)
	}

	ctx := context.Background()
	if err := db.RunMigrations(ctx, cfg.DatabaseURL); err != nil {
		log.Fatalf("migrations: %v", err)
	}

	pool, err := db.NewPool(ctx, cfg.DatabaseURL)
	if err != nil {
		log.Fatalf("db pool: %v", err)
	}
	defer pool.Close()

	manager := ws.NewManager()
	authH := handler.NewAuthHandler(pool, cfg)
	purchaseS := service.NewPurchaseService(pool)
	lotH := handler.NewLotHandler(pool, cfg, manager, purchaseS)
	auctionS := service.NewAuctionService(pool, manager, cfg.TickInterval)

	gin.SetMode(gin.ReleaseMode)
	r := gin.New()
	r.Use(gin.Logger(), gin.Recovery())
	r.Use(middleware.RequestTimeout(cfg.RequestTimeout))
	r.Static("/static", cfg.StaticDir)

	r.GET("/swagger/*any", ginSwagger.WrapHandler(swaggerFiles.Handler, ginSwagger.URL("/swagger/doc.json")))

	api := r.Group("/api")
	api.Use(middleware.NewRateLimiter(cfg.RateLimitPerMin).Middleware())
	{
		auth := api.Group("/auth")
		auth.POST("/register", authH.Register)
		auth.POST("/login", authH.Login)
		auth.POST("/refresh", authH.Refresh)
		auth.POST("/logout", authH.Logout)

		api.GET("/ws/lot/:id", lotH.WS)

		// Healthcheck endpoint for docker-compose / the orchestrator.
		api.GET("/healthz", func(c *gin.Context) {
			ctx, cancel := context.WithTimeout(c.Request.Context(), 2*time.Second)
			defer cancel()
			if err := pool.Ping(ctx); err != nil {
				c.JSON(http.StatusServiceUnavailable, gin.H{"status": "down", "error": err.Error()})
				return
			}
			c.JSON(http.StatusOK, gin.H{"status": "ok"})
		})

		me := api.Group("/me")
		me.Use(middleware.JWTAuth(cfg))
		me.GET("", authH.Me)
		me.POST("/deposit", authH.Deposit)
		me.GET("/bids", lotH.MyBids)
		me.GET("/transactions", lotH.Transactions)
		me.GET("/settings", authH.Settings)
		me.POST("/telegram", authH.SaveTelegram)
		me.POST("/telegram/link", authH.TelegramLink)

		lots := api.Group("/lots")
		lots.Use(middleware.OptionalJWTAuth(cfg))
		lots.GET("/:id", lotH.Get)
		lots.GET("/:id/bids", lotH.Bids)
		lots.GET("", lotH.List)

		protected := lots.Group("")
		protected.Use(middleware.JWTAuth(cfg))
		protected.POST("", lotH.Create)
		protected.DELETE("/:id", lotH.Delete)
		protected.PUT("/:id", lotH.Update)
		protected.POST("/:id/buy", lotH.Buy)
		protected.POST("/:id/bid", lotH.Bid)
	}

	srv := &http.Server{
		Addr:    cfg.HTTPAddr,
		Handler: r,
	}

	tickerCtx, tickerCancel := context.WithCancel(context.Background())
	defer tickerCancel()
	go auctionS.Start(tickerCtx)

	go func() {
		slog.Info("server listening", "addr", cfg.HTTPAddr)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("listen: %v", err)
		}
	}()

	quit := make(chan os.Signal, 1)
	signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)
	<-quit

	slog.Info("shutdown signal received")

	// 1. Stop the ticker.
	tickerCancel()

	// 2. Close WebSocket connections with a server_shutdown message.
	manager.ShutdownAll()

	// 3. Graceful HTTP shutdown: stop accepting requests and wait for in-flight
	//    ones to finish within the timeout.
	shCtx, shCancel := context.WithTimeout(context.Background(), cfg.ShutdownTimeout)
	defer shCancel()
	if err := srv.Shutdown(shCtx); err != nil {
		slog.Error("forced shutdown", "err", err)
	}
	slog.Info("server stopped")
}
