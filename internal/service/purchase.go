package service

import (
	"context"
	"encoding/json"
	"errors"

	"auctionhub/internal/repository"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type PurchaseResult struct {
	LotID      int64   `json:"lot_id"`
	Price      float64 `json:"price"`
	NewBalance float64 `json:"new_balance"`
	Status     string  `json:"status"`
}

type PurchaseService struct {
	pool *pgxpool.Pool
}

func NewPurchaseService(pool *pgxpool.Pool) *PurchaseService {
	return &PurchaseService{pool: pool}
}

// Buy performs a lot purchase in a single transaction:
//  1. check the Idempotency-Key (FOR UPDATE serializes duplicate requests);
//  2. SELECT ... FOR UPDATE on the lot;
//  3. verify the lot status and the buyer's available balance;
//  4. debit the buyer and credit the seller;
//  5. set status to sold and emit a price event.
//
// It returns (result, whether the request was already processed by key, error).
func (s *PurchaseService) Buy(ctx context.Context, lotID, buyerID int64, idemKey string) (*PurchaseResult, bool, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, false, err
	}
	defer tx.Rollback(ctx)

	if idemKey != "" {
		rec, err := repository.GetIdempotencyTx(ctx, tx, idemKey)
		if err != nil {
			return nil, false, err
		}
		if rec != nil {
			res := &PurchaseResult{}
			if len(rec.Response) > 0 {
				_ = json.Unmarshal(rec.Response, res)
			}
			return res, true, nil
		}
	}

	lot, err := repository.LockLotForUpdate(ctx, tx, lotID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, false, errors.New("lot not found")
		}
		return nil, false, err
	}
	if lot.Status != "active" {
		return nil, false, errors.New("lot is not available for purchase")
	}
	price := lot.CurrentPrice
	if price <= 0 {
		return nil, false, errors.New("lot price is invalid")
	}

	buyer, err := repository.GetUserByID(ctx, tx, buyerID)
	if err != nil {
		return nil, false, err
	}
	if buyer.Balance-buyer.Reserved < price {
		return nil, false, errors.New("insufficient available balance")
	}

	seller, err := repository.GetUserByID(ctx, tx, lot.OwnerID)
	if err != nil {
		return nil, false, err
	}

	if err := repository.AdjustBalance(ctx, tx, buyerID, -price); err != nil {
		return nil, false, err
	}
	if err := repository.AdjustBalance(ctx, tx, lot.OwnerID, price); err != nil {
		return nil, false, err
	}
	if err := repository.InsertBalanceHistoryTx(ctx, tx, buyerID, "purchase", -price, buyer.Balance-price, buyer.Reserved, &lotID); err != nil {
		return nil, false, err
	}
	if err := repository.InsertBalanceHistoryTx(ctx, tx, lot.OwnerID, "sale", price, seller.Balance+price, seller.Reserved, &lotID); err != nil {
		return nil, false, err
	}
	if err := repository.SetLotSoldTx(ctx, tx, lotID, buyerID); err != nil {
		return nil, false, err
	}
	if err := repository.InsertPriceEventTx(ctx, tx, lotID, price, "sale"); err != nil {
		return nil, false, err
	}

	if idemKey != "" {
		resp := PurchaseResult{LotID: lotID, Price: price, NewBalance: buyer.Balance - price, Status: "sold"}
		b, _ := json.Marshal(resp)
		if err := repository.SaveIdempotencyTx(ctx, tx, idemKey, lotID, buyerID, "completed", b); err != nil {
			return nil, false, err
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, false, err
	}

	return &PurchaseResult{
		LotID:      lotID,
		Price:      price,
		NewBalance: buyer.Balance - price,
		Status:     "sold",
	}, false, nil
}
