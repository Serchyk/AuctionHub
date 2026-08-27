package repository

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
)

// tsOrNull converts an optional time into a pgtype.Timestamp for query parameters.
func tsOrNull(t *time.Time) pgtype.Timestamp {
	if t == nil {
		return pgtype.Timestamp{Valid: false}
	}
	return pgtype.Timestamp{Time: *t, Valid: true}
}

// Querier abstracts database access: it is satisfied by both *pgxpool.Pool and
// pgx.Tx, so the same functions work for plain queries and inside transactions
// (e.g. SELECT ... FOR UPDATE and purchases).
type Querier interface {
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// Money is stored as float64: pgx scans numeric directly into float64, and on
// write PostgreSQL implicitly casts float8 back to numeric.
func toNumeric(f float64) float64 { return f }
func fromNumeric(n float64) float64 { return n }

