CREATE TABLE idempotency_keys (
    key TEXT PRIMARY KEY,
    lot_id BIGINT NOT NULL,
    user_id BIGINT NOT NULL,
    status TEXT NOT NULL,
    response JSONB,
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX idx_idempotency_lot_user ON idempotency_keys(lot_id, user_id);
