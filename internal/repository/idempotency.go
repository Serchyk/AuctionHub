package repository

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
)

func InsertPriceEventTx(ctx context.Context, tx pgx.Tx, lotID int64, price float64, reason string) error {
	_, err := tx.Exec(ctx,
		`INSERT INTO price_events (lot_id, new_price, reason) VALUES ($1,$2,$3)`,
		lotID, toNumeric(price), reason,
	)
	return err
}

type IdempotencyRecord struct {
	Key      string
	LotID    int64
	UserID   int64
	Status   string
	Response []byte
}

// GetIdempotencyTx returns the record for a key, locked with FOR UPDATE, so
// that repeated requests with the same key are serialized and cannot charge
// the user twice.
func GetIdempotencyTx(ctx context.Context, tx pgx.Tx, key string) (*IdempotencyRecord, error) {
	r := &IdempotencyRecord{}
	var resp []byte
	err := tx.QueryRow(ctx,
		`SELECT key, lot_id, user_id, status, response FROM idempotency_keys WHERE key=$1 FOR UPDATE`,
		key,
	).Scan(&r.Key, &r.LotID, &r.UserID, &r.Status, &resp)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil
		}
		return nil, err
	}
	r.Response = resp
	return r, nil
}

func SaveIdempotencyTx(ctx context.Context, tx pgx.Tx, key string, lotID, userID int64, status string, response []byte) error {
	_, err := tx.Exec(ctx,
		`INSERT INTO idempotency_keys (key, lot_id, user_id, status, response) VALUES ($1,$2,$3,$4,$5)`,
		key, lotID, userID, status, response,
	)
	return err
}
