-- Full-text search over both Cyrillic and Latin text: the 'simple' config indexes
-- both Russian and English words (unlike 'english', which drops Cyrillic).
DROP INDEX IF EXISTS idx_lots_search;

CREATE INDEX idx_lots_search ON lots USING GIN (
    to_tsvector('simple', title || ' ' || COALESCE(description, ''))
);
