package repository

import (
	"context"
	"time"

	"auctionhub/internal/models"
	"auctionhub/internal/utils"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

func CreateUser(ctx context.Context, db Querier, email, passwordHash, role string) (*models.User, error) {
	u := &models.User{}
	var nBalance, nReserved float64
	err := db.QueryRow(ctx,
		`INSERT INTO users (email, password_hash, role) VALUES ($1,$2,$3)
		 RETURNING id, email, password_hash, role, balance, reserved, created_at`,
		email, passwordHash, role,
	).Scan(&u.ID, &u.Email, &u.PasswordHash, &u.Role, &nBalance, &nReserved, &u.CreatedAt)
	if err != nil {
		return nil, err
	}
	u.Balance = fromNumeric(nBalance)
	u.Reserved = fromNumeric(nReserved)
	return u, nil
}

func GetUserByEmail(ctx context.Context, db Querier, email string) (*models.User, error) {
	u := &models.User{}
	var nBalance, nReserved float64
	err := db.QueryRow(ctx,
		`SELECT id, email, password_hash, role, balance, reserved, created_at FROM users WHERE email=$1`,
		email,
	).Scan(&u.ID, &u.Email, &u.PasswordHash, &u.Role, &nBalance, &nReserved, &u.CreatedAt)
	if err != nil {
		return nil, err
	}
	u.Balance = fromNumeric(nBalance)
	u.Reserved = fromNumeric(nReserved)
	return u, nil
}

func GetUserByID(ctx context.Context, db Querier, id int64) (*models.User, error) {
	u := &models.User{}
	var nBalance, nReserved float64
	var telegram *string
	err := db.QueryRow(ctx,
		`SELECT id, email, password_hash, role, balance, reserved, telegram, created_at FROM users WHERE id=$1`,
		id,
	).Scan(&u.ID, &u.Email, &u.PasswordHash, &u.Role, &nBalance, &nReserved, &telegram, &u.CreatedAt)
	if err != nil {
		return nil, err
	}
	u.Balance = fromNumeric(nBalance)
	u.Reserved = fromNumeric(nReserved)
	u.Telegram = telegram
	return u, nil
}

// LockUserTx locks the user row with FOR UPDATE within a transaction.
func LockUserTx(ctx context.Context, tx pgx.Tx, id int64) (*models.User, error) {
	u := &models.User{}
	var nBalance, nReserved float64
	err := tx.QueryRow(ctx,
		`SELECT id, email, password_hash, role, balance, reserved, created_at FROM users WHERE id=$1 FOR UPDATE`,
		id,
	).Scan(&u.ID, &u.Email, &u.PasswordHash, &u.Role, &nBalance, &nReserved, &u.CreatedAt)
	if err != nil {
		return nil, err
	}
	u.Balance = fromNumeric(nBalance)
	u.Reserved = fromNumeric(nReserved)
	return u, nil
}

// AdjustReserved changes the reserved balance (delta may be negative).
func AdjustReserved(ctx context.Context, db Querier, userID int64, delta float64) error {
	_, err := db.Exec(ctx,
		`UPDATE users SET reserved = GREATEST(0, reserved + $1) WHERE id=$2`,
		toNumeric(delta), userID,
	)
	return err
}

// AdjustBalance changes the balance within a transaction (a negative delta debits).
func AdjustBalance(ctx context.Context, tx pgx.Tx, userID int64, delta float64) error {
	_, err := tx.Exec(ctx,
		`UPDATE users SET balance = balance + $1 WHERE id=$2`,
		toNumeric(delta), userID,
	)
	return err
}

// AddBalance tops up the balance outside a transaction (used by the deposit endpoint).
func AddBalance(ctx context.Context, db Querier, userID int64, delta float64) error {
	_, err := db.Exec(ctx,
		`UPDATE users SET balance = balance + $1 WHERE id=$2`,
		toNumeric(delta), userID,
	)
	return err
}

// BalanceTxn represents a single balance-history entry for a user.
type BalanceTxn struct {
	ID            int64     `json:"id"`
	UserID        int64     `json:"user_id"`
	Kind          string    `json:"kind"`
	Delta         float64   `json:"delta"`
	BalanceAfter  float64   `json:"balance_after"`
	ReservedAfter float64   `json:"reserved_after"`
	LotID         *int64    `json:"lot_id,omitempty"`
	CreatedAt     time.Time `json:"created_at"`
}

// InsertBalanceHistoryTx appends an entry to the balance history (within a transaction).
// reservedAfter is the reserved balance right after the operation (used to show spendable funds).
func InsertBalanceHistoryTx(ctx context.Context, db Querier, userID int64, kind string, delta, balanceAfter, reservedAfter float64, lotID *int64) error {
	_, err := db.Exec(ctx,
		`INSERT INTO balance_history (user_id, kind, delta, balance_after, reserved_after, lot_id, created_at) VALUES ($1,$2,$3,$4,$5,$6,now())`,
		userID, kind, toNumeric(delta), toNumeric(balanceAfter), toNumeric(reservedAfter), lotID,
	)
	return err
}

// ListBalanceHistory returns the user's balance history, newest first.
func ListBalanceHistory(ctx context.Context, db Querier, userID int64, limit, offset int) ([]BalanceTxn, error) {
	if limit <= 0 {
		limit = 50
	}
	if offset < 0 {
		offset = 0
	}
	rows, err := db.Query(ctx,
		`SELECT id, user_id, kind, delta, balance_after, reserved_after, lot_id, created_at
		 FROM balance_history WHERE user_id=$1 ORDER BY created_at DESC, id DESC LIMIT $2 OFFSET $3`,
		userID, limit, offset,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]BalanceTxn, 0)
	for rows.Next() {
		var t BalanceTxn
		var nDelta, nAfter, nReserved float64
		var lotID pgtype.Int8
		if err := rows.Scan(&t.ID, &t.UserID, &t.Kind, &nDelta, &nAfter, &nReserved, &lotID, &t.CreatedAt); err != nil {
			return nil, err
		}
		t.Delta = fromNumeric(nDelta)
		t.BalanceAfter = fromNumeric(nAfter)
		t.ReservedAfter = fromNumeric(nReserved)
		if lotID.Valid {
			v := lotID.Int64
			t.LotID = &v
		}
		out = append(out, t)
	}
	return out, rows.Err()
}

// SaveTelegram stores the user's Telegram handle (without the leading '@').
func SaveTelegram(ctx context.Context, db Querier, userID int64, handle string) error {
	_, err := db.Exec(ctx, `UPDATE users SET telegram=$1 WHERE id=$2`, handle, userID)
	return err
}

// CreateTgToken mints a one-time linking token for the Telegram connect flow.
func CreateTgToken(ctx context.Context, db Querier, userID int64) (string, error) {
	tok, err := utils.GenerateRefreshToken()
	if err != nil {
		return "", err
	}
	if _, err := db.Exec(ctx, `UPDATE users SET tg_token=$1 WHERE id=$2`, tok, userID); err != nil {
		return "", err
	}
	return tok, nil
}

// LinkTgByToken consumes a linking token and attaches the Telegram chat id to the user.
func LinkTgByToken(ctx context.Context, db Querier, token string, chatID int64) (int64, error) {
	var uid int64
	err := db.QueryRow(ctx,
		`UPDATE users SET tg_chat_id=$1, tg_token=NULL WHERE tg_token=$2 RETURNING id`,
		chatID, token,
	).Scan(&uid)
	return uid, err
}

// GetTelegramStatus reports the stored handle and whether the account is linked to Telegram.
func GetTelegramStatus(ctx context.Context, db Querier, userID int64) (telegram *string, linked bool, err error) {
	var tg *string
	var chat *int64
	if err := db.QueryRow(ctx, `SELECT telegram, tg_chat_id FROM users WHERE id=$1`, userID).Scan(&tg, &chat); err != nil {
		return nil, false, err
	}
	if tg != nil {
		telegram = tg
	}
	linked = chat != nil
	return telegram, linked, nil
}
