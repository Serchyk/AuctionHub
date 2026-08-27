package repository

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
)

func CreateRefreshToken(ctx context.Context, db Querier, userID int64, tokenHash string, expiresAt time.Time) error {
	_, err := db.Exec(ctx,
		`INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1,$2,$3)`,
		userID, tokenHash, expiresAt,
	)
	return err
}

// GetRefreshUserID verifies the refresh token by its hash, deletes expired ones,
// and returns the owner's user_id. Errors if the token is missing or expired.
func GetRefreshUserID(ctx context.Context, db Querier, tokenHash string) (int64, error) {
	var userID int64
	var expiresAt time.Time
	err := db.QueryRow(ctx,
		`SELECT user_id, expires_at FROM refresh_tokens WHERE token_hash=$1`,
		tokenHash,
	).Scan(&userID, &expiresAt)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return 0, errors.New("refresh token not found")
		}
		return 0, err
	}
	if time.Now().After(expiresAt) {
		_ = DeleteRefreshToken(ctx, db, tokenHash)
		return 0, errors.New("refresh token expired")
	}
	return userID, nil
}

func DeleteRefreshToken(ctx context.Context, db Querier, tokenHash string) error {
	_, err := db.Exec(ctx, `DELETE FROM refresh_tokens WHERE token_hash=$1`, tokenHash)
	return err
}

func DeleteUserRefreshTokens(ctx context.Context, db Querier, userID int64) error {
	_, err := db.Exec(ctx, `DELETE FROM refresh_tokens WHERE user_id=$1`, userID)
	return err
}
