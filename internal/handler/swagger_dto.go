package handler

// The types below exist only so swaggo can generate request schemas for the
// OpenAPI docs. The handlers themselves parse the JSON/form fields directly.

type authRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

type refreshRequest struct {
	RefreshToken string `json:"refresh_token"`
}

type depositRequest struct {
	Amount float64 `json:"amount"`
}

type saveTelegramRequest struct {
	Telegram string `json:"telegram"`
}

type createLotRequest struct {
	Title           string  `json:"title"`
	Description     string  `json:"description"`
	BasePrice       float64 `json:"base_price"`
	AuctionType     string  `json:"auction_type"`
	FloorPrice      float64 `json:"floor_price"`
	DurationMinutes int     `json:"duration_minutes"`
}

type updateLotRequest struct {
	Title        string   `json:"title"`
	Description  string   `json:"description"`
	BasePrice    float64  `json:"base_price"`
	RemoveImages []string `json:"remove_images"`
}

type bidRequest struct {
	Amount float64 `json:"amount"`
}
