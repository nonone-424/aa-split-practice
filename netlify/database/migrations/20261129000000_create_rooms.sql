CREATE TABLE table_rooms (
  code TEXT PRIMARY KEY CHECK (code ~ '^[A-F0-9]{8}$'),
  state JSONB NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX table_rooms_expiry ON table_rooms(expires_at);
