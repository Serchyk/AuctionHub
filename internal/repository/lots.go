package repository

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"

	"auctionhub/internal/models"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

func CreateLotTx(ctx context.Context, tx pgx.Tx, ownerID int64, title, description string, basePrice float64, auctionType string, floorPrice float64, durationMinutes int, endTime *time.Time) (int64, error) {
	var id int64
	err := tx.QueryRow(ctx,
		`INSERT INTO lots (title, description, base_price, current_price, owner_id, status, auction_type, floor_price, duration_minutes, end_time)
		 VALUES ($1,$2,$3,$3,$4,'active',$5,$6,$7,$8) RETURNING id`,
		title, description, toNumeric(basePrice), ownerID, auctionType, toNumeric(floorPrice), durationMinutes, tsOrNull(endTime),
	).Scan(&id)
	return id, err
}

func InsertImageTx(ctx context.Context, tx pgx.Tx, lotID int64, path string, primary bool) error {
	_, err := tx.Exec(ctx,
		`INSERT INTO lot_images (lot_id, file_path, is_primary) VALUES ($1,$2,$3)`,
		lotID, path, primary,
	)
	return err
}

func CountImagesTx(ctx context.Context, tx pgx.Tx, lotID int64) (int, error) {
	var n int
	err := tx.QueryRow(ctx, `SELECT count(*) FROM lot_images WHERE lot_id=$1`, lotID).Scan(&n)
	return n, err
}

func DeleteImageByPathTx(ctx context.Context, tx pgx.Tx, lotID int64, path string) error {
	_, err := tx.Exec(ctx, `DELETE FROM lot_images WHERE lot_id=$1 AND file_path=$2`, lotID, path)
	return err
}

func scanLot(l *models.Lot, nBase, nCur, nFloor *float64, ts *pgtype.Timestamp, buyerID *sql.NullInt64) {
	l.BasePrice = fromNumeric(*nBase)
	l.CurrentPrice = fromNumeric(*nCur)
	l.FloorPrice = fromNumeric(*nFloor)
	if ts != nil && ts.Valid {
		t := ts.Time
		l.EndTime = &t
	}
	if buyerID != nil && buyerID.Valid {
		b := buyerID.Int64
		l.BuyerID = &b
	}
}

func GetLotByID(ctx context.Context, db Querier, id int64) (*models.Lot, error) {
	l := &models.Lot{}
	var nBase, nCur, nFloor float64
	var ts pgtype.Timestamp
	var buyerID sql.NullInt64
	err := db.QueryRow(ctx,
		`SELECT id, title, description, base_price, current_price, status, owner_id, created_at, updated_at,
		        auction_type, floor_price, duration_minutes, end_time, buyer_id
		 FROM lots WHERE id=$1`, id,
	).Scan(&l.ID, &l.Title, &l.Description, &nBase, &nCur, &l.Status, &l.OwnerID, &l.CreatedAt, &l.UpdatedAt,
		&l.AuctionType, &nFloor, &l.DurationMinutes, &ts, &buyerID)
	if err != nil {
		return nil, err
	}
	scanLot(l, &nBase, &nCur, &nFloor, &ts, &buyerID)
	l.Images = make([]string, 0)

	rows, err := db.Query(ctx, `SELECT file_path FROM lot_images WHERE lot_id=$1 ORDER BY id`, id)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var p string
		if err := rows.Scan(&p); err != nil {
			return nil, err
		}
		l.Images = append(l.Images, p)
	}
	return l, nil
}

func ListLots(ctx context.Context, db Querier, search, status, auctionType string, owner, buyer int64, page, limit int) ([]models.Lot, int, error) {
	if page < 1 {
		page = 1
	}
	if limit < 1 {
		limit = 20
	}
	offset := (page - 1) * limit

	where := ""
	args := []any{}
	if status != "" {
		args = append(args, status)
		where += fmt.Sprintf(" AND status=$%d", len(args))
	}
	if auctionType != "" {
		args = append(args, auctionType)
		where += fmt.Sprintf(" AND auction_type=$%d", len(args))
	}
	if search != "" {
		args = append(args, search)
		where += fmt.Sprintf(" AND (to_tsvector('simple', title || ' ' || COALESCE(description,'')) @@ plainto_tsquery('simple', $%d) OR title ILIKE '%%' || $%d || '%%')", len(args), len(args))
	}
	if owner > 0 {
		args = append(args, owner)
		where += fmt.Sprintf(" AND owner_id=$%d", len(args))
	}
	if buyer > 0 {
		args = append(args, buyer)
		where += fmt.Sprintf(" AND buyer_id=$%d", len(args))
	}

	var total int
	if err := db.QueryRow(ctx, `SELECT count(*) FROM lots WHERE 1=1`+where, args...).Scan(&total); err != nil {
		return nil, 0, err
	}

	args = append(args, limit, offset)
	rows, err := db.Query(ctx,
		`SELECT id, title, description, base_price, current_price, status, owner_id, created_at, updated_at,
		        auction_type, floor_price, duration_minutes, end_time, buyer_id
		 FROM lots WHERE 1=1`+where+fmt.Sprintf(" ORDER BY created_at DESC LIMIT $%d OFFSET $%d", len(args)-1, len(args)),
		args...,
	)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	lots := make([]models.Lot, 0)
	for rows.Next() {
		l := models.Lot{}
		var nBase, nCur, nFloor float64
		var ts pgtype.Timestamp
		var buyerID sql.NullInt64
		if err := rows.Scan(&l.ID, &l.Title, &l.Description, &nBase, &nCur, &l.Status, &l.OwnerID, &l.CreatedAt, &l.UpdatedAt,
			&l.AuctionType, &nFloor, &l.DurationMinutes, &ts, &buyerID); err != nil {
			return nil, 0, err
		}
		scanLot(&l, &nBase, &nCur, &nFloor, &ts, &buyerID)
		lots = append(lots, l)
	}

	if len(lots) > 0 {
		ids := make([]int64, len(lots))
		for i, l := range lots {
			ids[i] = l.ID
		}
		imgRows, err := db.Query(ctx,
			`SELECT lot_id, file_path FROM lot_images WHERE lot_id = ANY($1) ORDER BY id`, ids)
		if err != nil {
			return nil, 0, err
		}
		defer imgRows.Close()
		byLot := make(map[int64][]string)
		for imgRows.Next() {
			var lid int64
			var p string
			if err := imgRows.Scan(&lid, &p); err != nil {
				return nil, 0, err
			}
			byLot[lid] = append(byLot[lid], p)
		}
		for i := range lots {
			if imgs, ok := byLot[lots[i].ID]; ok {
				lots[i].Images = imgs
			} else {
				lots[i].Images = make([]string, 0)
			}
		}
	}

	return lots, total, nil
}

func SetLotStatus(ctx context.Context, db Querier, id int64, status string) error {
	_, err := db.Exec(ctx, `UPDATE lots SET status=$1, updated_at=NOW() WHERE id=$2`, status, id)
	return err
}

// SetLotSoldTx marks the lot as sold and records the buyer (for the "purchased" filter).
func SetLotSoldTx(ctx context.Context, tx pgx.Tx, id, buyerID int64) error {
	_, err := tx.Exec(ctx,
		`UPDATE lots SET status='sold', buyer_id=$1, updated_at=NOW() WHERE id=$2`,
		buyerID, id,
	)
	return err
}

func UpdateLotTx(ctx context.Context, tx pgx.Tx, id int64, title, description string, basePrice, currentPrice float64) error {
	_, err := tx.Exec(ctx,
		`UPDATE lots SET title=$1, description=$2, base_price=$3, current_price=$4, updated_at=NOW() WHERE id=$5`,
		title, description, toNumeric(basePrice), toNumeric(currentPrice), id,
	)
	return err
}

// LockLotForUpdate locks the lot row with pessimistic locking within tx.
func LockLotForUpdate(ctx context.Context, tx pgx.Tx, id int64) (*models.Lot, error) {
	l := &models.Lot{}
	var nBase, nCur, nFloor float64
	var ts pgtype.Timestamp
	var buyerID sql.NullInt64
	err := tx.QueryRow(ctx,
		`SELECT id, title, description, base_price, current_price, status, owner_id, created_at, updated_at,
		        auction_type, floor_price, duration_minutes, end_time, buyer_id
		 FROM lots WHERE id=$1 FOR UPDATE`, id,
	).Scan(&l.ID, &l.Title, &l.Description, &nBase, &nCur, &l.Status, &l.OwnerID, &l.CreatedAt, &l.UpdatedAt,
		&l.AuctionType, &nFloor, &l.DurationMinutes, &ts, &buyerID)
	if err != nil {
		return nil, err
	}
	scanLot(l, &nBase, &nCur, &nFloor, &ts, &buyerID)
	return l, nil
}

func UpdatePriceTx(ctx context.Context, tx pgx.Tx, id int64, price float64) error {
	_, err := tx.Exec(ctx, `UPDATE lots SET current_price=$1, updated_at=NOW() WHERE id=$2`, toNumeric(price), id)
	return err
}

// --- Bids (English auction) ---

func InsertBidTx(ctx context.Context, tx pgx.Tx, lotID, userID int64, amount float64) error {
	_, err := tx.Exec(ctx,
		`INSERT INTO bids (lot_id, user_id, amount) VALUES ($1,$2,$3)`,
		lotID, userID, toNumeric(amount),
	)
	return err
}

// GetHighestBid returns the lot's highest bid (the winner at close time).
func GetHighestBid(ctx context.Context, db Querier, lotID int64) (amount float64, userID int64, found bool, err error) {
	var nAmt float64
	err = db.QueryRow(ctx,
		`SELECT amount, user_id FROM bids WHERE lot_id=$1 ORDER BY amount DESC, id DESC LIMIT 1`,
		lotID,
	).Scan(&nAmt, &userID)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, 0, false, nil
	}
	if err != nil {
		return 0, 0, false, err
	}
	return fromNumeric(nAmt), userID, true, nil
}

func GetBidsByLot(ctx context.Context, db Querier, lotID int64) ([]models.Bid, error) {
	rows, err := db.Query(ctx,
		`SELECT id, lot_id, user_id, amount, created_at FROM bids WHERE lot_id=$1 ORDER BY amount DESC, id DESC`,
		lotID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	bids := make([]models.Bid, 0)
	for rows.Next() {
		var b models.Bid
		var nAmt float64
		if err := rows.Scan(&b.ID, &b.LotID, &b.UserID, &nAmt, &b.CreatedAt); err != nil {
			return nil, err
		}
		b.Amount = fromNumeric(nAmt)
		bids = append(bids, b)
	}
	return bids, nil
}

// CountBidsByLot returns the number of bids on a lot (used to block price edits).
func CountBidsByLot(ctx context.Context, db Querier, lotID int64) (int, error) {
	var n int
	err := db.QueryRow(ctx, `SELECT count(*) FROM bids WHERE lot_id=$1`, lotID).Scan(&n)
	if err != nil {
		return 0, err
	}
	return n, nil
}

// ReleaseLotReservationsTx releases every participant's reserved funds for the lot
// (on cancel/completion): each user's reservation is reduced by their highest bid.
func ReleaseLotReservationsTx(ctx context.Context, tx pgx.Tx, lotID int64) error {
	_, err := tx.Exec(ctx,
		`UPDATE users u SET reserved = GREATEST(0, u.reserved - s.amt)
		 FROM (SELECT user_id, MAX(amount) AS amt FROM bids WHERE lot_id=$1 GROUP BY user_id) s
		 WHERE u.id = s.user_id`,
		lotID,
	)
	return err
}

// UserBid is a user's bid together with its lot data (for the "My Bids" page).
type UserBid struct {
	LotID        int64     `json:"lot_id"`
	LotTitle     string    `json:"lot_title"`
	LotStatus    string    `json:"lot_status"`
	AuctionType  string    `json:"auction_type"`
	CurrentPrice float64   `json:"current_price"`
	Amount       float64   `json:"amount"`
	IsLeading    bool      `json:"is_leading"`
	CreatedAt    time.Time `json:"created_at"`
}

func ListUserBids(ctx context.Context, db Querier, userID int64, limit, offset int) ([]UserBid, error) {
	if limit <= 0 {
		limit = 50
	}
	if offset < 0 {
		offset = 0
	}
	rows, err := db.Query(ctx,
		`SELECT b.lot_id, l.title, l.status, l.auction_type, l.current_price, b.amount, b.created_at,
		        (b.amount = (SELECT MAX(amount) FROM bids WHERE lot_id = b.lot_id))
		 FROM bids b JOIN lots l ON l.id = b.lot_id
		 WHERE b.user_id=$1 ORDER BY b.created_at DESC, b.id DESC LIMIT $2 OFFSET $3`,
		userID, limit, offset,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]UserBid, 0)
	for rows.Next() {
		var b UserBid
		var nAmount, nCur float64
		if err := rows.Scan(&b.LotID, &b.LotTitle, &b.LotStatus, &b.AuctionType, &nCur, &nAmount, &b.CreatedAt, &b.IsLeading); err != nil {
			return nil, err
		}
		b.Amount = fromNumeric(nAmount)
		b.CurrentPrice = fromNumeric(nCur)
		out = append(out, b)
	}
	return out, rows.Err()
}
