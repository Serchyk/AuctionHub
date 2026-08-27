CREATE TABLE price_events (
    id BIGSERIAL PRIMARY KEY,
    lot_id BIGINT NOT NULL REFERENCES lots(id) ON DELETE CASCADE,
    new_price DECIMAL(12,2) NOT NULL,
    reason TEXT NOT NULL DEFAULT 'tick',
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX idx_price_events_lot ON price_events(lot_id, id DESC);

-- Event sourcing: the current price is aggregated from the latest price event.
-- lots.current_price is kept as a cache of the latest aggregate for fast reads/search;
-- the single source of truth for price history is price_events.
CREATE OR REPLACE FUNCTION latest_price(p_lot_id BIGINT) RETURNS DECIMAL(12,2) AS $$
    SELECT new_price FROM price_events WHERE lot_id = p_lot_id ORDER BY id DESC LIMIT 1;
$$ LANGUAGE sql STABLE;
