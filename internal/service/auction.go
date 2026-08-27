package service

import (
	"context"
	"log/slog"
	"math"
	"time"

	"auctionhub/internal/repository"
	"auctionhub/internal/ws"

	"github.com/jackc/pgx/v5/pgxpool"
)

// dutchPrice computes the current price of a Dutch auction: a linear decline
// from base to floor over durationMinutes. After the time elapses the price is floor.
func dutchPrice(base, floor float64, createdAt, now time.Time, durationMinutes int) float64 {
	if durationMinutes <= 0 {
		return base
	}
	total := float64(durationMinutes) * 60.0
	elapsed := now.Sub(createdAt).Seconds()
	if elapsed >= total {
		return floor
	}
	if elapsed <= 0 {
		return base
	}
	frac := elapsed / total
	p := base - (base-floor)*frac
	if p < floor {
		p = floor
	}
	return math.Round(p*100) / 100
}

type AuctionService struct {
	pool     *pgxpool.Pool
	manager  *ws.Manager
	interval time.Duration
}

func NewAuctionService(pool *pgxpool.Pool, manager *ws.Manager, interval time.Duration) *AuctionService {
	return &AuctionService{pool: pool, manager: manager, interval: interval}
}

func (s *AuctionService) Start(ctx context.Context) {
	ticker := time.NewTicker(s.interval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			slog.Info("auction ticker stopped")
			return
		case <-ticker.C:
			s.tick(ctx)
		}
	}
}

// tick recomputes only active auction lots (dutch/english).
func (s *AuctionService) tick(ctx context.Context) {
	defer func() {
		if r := recover(); r != nil {
			slog.Error("recovered in auction tick", "err", r)
		}
	}()

	rows, err := s.pool.Query(ctx, `SELECT id FROM lots WHERE status='active' AND auction_type IN ('dutch','english')`)
	if err != nil {
		slog.Error("tick list lots", "err", err)
		return
	}
	var ids []int64
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			slog.Error("tick scan", "err", err)
			return
		}
		ids = append(ids, id)
	}
	rows.Close()

	for _, id := range ids {
		s.processLot(ctx, id)
	}
}

func (s *AuctionService) processLot(ctx context.Context, id int64) {
	defer func() {
		if r := recover(); r != nil {
			slog.Error("recovered in processLot", "id", id, "err", r)
		}
	}()

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		slog.Error("processLot begin", "id", id, "err", err)
		return
	}
	defer tx.Rollback(ctx)

	lot, err := repository.LockLotForUpdate(ctx, tx, id)
	if err != nil {
		return
	}
	if lot.Status != "active" {
		return
	}

	switch lot.AuctionType {
	case "dutch":
		newPrice := dutchPrice(lot.BasePrice, lot.FloorPrice, lot.CreatedAt, time.Now(), lot.DurationMinutes)
		if math.Abs(newPrice-lot.CurrentPrice) < 0.005 {
			return
		}
		if err := repository.UpdatePriceTx(ctx, tx, id, newPrice); err != nil {
			slog.Error("processLot dutch update", "id", id, "err", err)
			return
		}
		if err := repository.InsertPriceEventTx(ctx, tx, id, newPrice, "tick"); err != nil {
			slog.Error("processLot dutch price_event", "id", id, "err", err)
			return
		}
		if err := tx.Commit(ctx); err != nil {
			slog.Error("processLot dutch commit", "id", id, "err", err)
			return
		}
		s.manager.Price(id, newPrice)

	case "english":
		if lot.EndTime == nil || time.Now().Before(*lot.EndTime) {
			return
		}
		// Auction finished: determine the winner.
		amount, bidder, found, err := repository.GetHighestBid(ctx, tx, id)
		if err != nil {
			slog.Error("processLot highest bid", "id", id, "err", err)
			return
		}
		if !found {
			if err := repository.SetLotStatus(ctx, tx, id, "expired"); err != nil {
				slog.Error("processLot expire", "id", id, "err", err)
				return
			}
			if err := tx.Commit(ctx); err != nil {
				return
			}
			s.manager.Update(id, lot.CurrentPrice, "expired")
			return
		}
		buyer, err := repository.GetUserByID(ctx, tx, bidder)
		if err != nil {
			slog.Error("processLot buyer", "id", id, "err", err)
			return
		}
		if buyer.Balance < amount {
			// Winner has insufficient funds — the lot expires unsold.
			// Release their reserved funds.
			_ = repository.AdjustReserved(ctx, tx, bidder, -amount)
			if err := repository.SetLotStatus(ctx, tx, id, "expired"); err != nil {
				return
			}
			if err := tx.Commit(ctx); err != nil {
				return
			}
			s.manager.Update(id, lot.CurrentPrice, "expired")
			return
		}
		seller, err := repository.GetUserByID(ctx, tx, lot.OwnerID)
		if err != nil {
			slog.Error("processLot seller", "id", id, "err", err)
			return
		}
		if err := repository.AdjustBalance(ctx, tx, bidder, -amount); err != nil {
			slog.Error("processLot debit", "id", id, "err", err)
			return
		}
		// The debited bid was reserved — release the reservation.
		if err := repository.AdjustReserved(ctx, tx, bidder, -amount); err != nil {
			slog.Error("processLot release reserved", "id", id, "err", err)
			return
		}
		if err := repository.AdjustBalance(ctx, tx, lot.OwnerID, amount); err != nil {
			slog.Error("processLot credit", "id", id, "err", err)
			return
		}
		if err := repository.InsertBalanceHistoryTx(ctx, tx, bidder, "purchase", -amount, buyer.Balance-amount, buyer.Reserved-amount, &id); err != nil {
			slog.Error("processLot history buyer", "id", id, "err", err)
			return
		}
		if err := repository.InsertBalanceHistoryTx(ctx, tx, lot.OwnerID, "sale", amount, seller.Balance+amount, seller.Reserved, &id); err != nil {
			slog.Error("processLot history seller", "id", id, "err", err)
			return
		}
		if err := repository.SetLotSoldTx(ctx, tx, id, bidder); err != nil {
			slog.Error("processLot sold", "id", id, "err", err)
			return
		}
		if err := repository.InsertPriceEventTx(ctx, tx, id, amount, "sale"); err != nil {
			slog.Error("processLot sale event", "id", id, "err", err)
			return
		}
		if err := tx.Commit(ctx); err != nil {
			slog.Error("processLot english commit", "id", id, "err", err)
			return
		}
		s.manager.Sold(id)
	}
}
