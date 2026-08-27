package models

import "time"

type User struct {
	ID           int64     `json:"id"`
	Email        string    `json:"email"`
	PasswordHash string    `json:"-"`
	Role         string    `json:"role"`
	Balance      float64   `json:"balance"`
	Reserved     float64   `json:"reserved"`
	Telegram     *string   `json:"telegram,omitempty"`
	TgChatID     *int64    `json:"-"`
	TgToken      *string   `json:"-"`
	CreatedAt    time.Time `json:"created_at"`
}

type Lot struct {
	ID              int64     `json:"id"`
	Title           string    `json:"title"`
	Description     string    `json:"description"`
	BasePrice       float64   `json:"base_price"`
	CurrentPrice    float64   `json:"current_price"`
	Status          string    `json:"status"`
	OwnerID         int64     `json:"owner_id"`
	CreatedAt       time.Time `json:"created_at"`
	UpdatedAt       time.Time `json:"updated_at"`
	Images          []string  `json:"images"`
	AuctionType     string    `json:"auction_type"`
	FloorPrice      float64   `json:"floor_price"`
	DurationMinutes int       `json:"duration_minutes"`
	EndTime         *time.Time `json:"end_time,omitempty"`
	BuyerID         *int64    `json:"buyer_id,omitempty"`
}

type Bid struct {
	ID        int64     `json:"id"`
	LotID     int64     `json:"lot_id"`
	UserID    int64     `json:"user_id"`
	Amount    float64   `json:"amount"`
	CreatedAt time.Time `json:"created_at"`
}

type LotImage struct {
	ID        int64  `json:"id"`
	LotID     int64  `json:"lot_id"`
	FilePath  string `json:"file_path"`
	IsPrimary bool   `json:"is_primary"`
}

type PriceEvent struct {
	ID        int64     `json:"id"`
	LotID     int64     `json:"lot_id"`
	NewPrice  float64   `json:"new_price"`
	Reason    string    `json:"reason"`
	CreatedAt time.Time `json:"created_at"`
}
