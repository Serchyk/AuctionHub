ALTER TABLE users ADD COLUMN telegram TEXT;
ALTER TABLE users ADD COLUMN tg_chat_id BIGINT;
ALTER TABLE users ADD COLUMN tg_token TEXT;

CREATE TABLE tg_notify_log (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    lot_id BIGINT NOT NULL REFERENCES lots(id) ON DELETE CASCADE,
    bid_id BIGINT,
    kind TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT NOW()
);
CREATE INDEX idx_tg_notify_log_user ON tg_notify_log(user_id);
CREATE INDEX idx_tg_notify_log_lot ON tg_notify_log(lot_id);
