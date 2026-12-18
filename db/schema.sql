-- Relay schema: full setup for a NEW, empty database (e.g. production or a test branch).
-- Run once:  psql "$DATABASE_URL" -f db/schema.sql
-- Reconstructed from the code, not dumped from Neon. Compare it with your
-- real tables before trusting it (constraints and defaults may differ).

CREATE TABLE IF NOT EXISTS users (
  id         SERIAL PRIMARY KEY,
  email      TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS api_keys (
  id         SERIAL PRIMARY KEY,
  user_id    INT NOT NULL REFERENCES users(id),
  key_hash   TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Feature 2: where customers want events sent, and the events themselves.

CREATE TABLE IF NOT EXISTS endpoints (
  id             SERIAL PRIMARY KEY,
  user_id        INT NOT NULL REFERENCES users(id),
  url            TEXT NOT NULL,
  signing_secret TEXT NOT NULL,  -- stored readable on purpose: Relay must USE it to sign
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS events (
  id         SERIAL PRIMARY KEY,
  user_id    INT NOT NULL REFERENCES users(id),
  payload    JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS endpoints_user_id_idx ON endpoints (user_id);
CREATE INDEX IF NOT EXISTS events_user_id_idx ON events (user_id);

-- Feature 3: delivery state, attempt logs, no duplicate endpoint URLs.

CREATE UNIQUE INDEX IF NOT EXISTS endpoints_user_url_idx ON endpoints (user_id, url);

CREATE TABLE IF NOT EXISTS deliveries (
  id               SERIAL PRIMARY KEY,
  event_id         INT NOT NULL REFERENCES events(id),
  endpoint_id      INT NOT NULL REFERENCES endpoints(id),
  status           TEXT NOT NULL DEFAULT 'pending'
                   CHECK (status IN ('pending', 'in_progress', 'delivered', 'failed')),
  attempts         INT NOT NULL DEFAULT 0,
  next_attempt_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  locked_until     TIMESTAMPTZ,
  last_status_code INT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (event_id, endpoint_id)
);

CREATE INDEX IF NOT EXISTS deliveries_due_idx
  ON deliveries (next_attempt_at) WHERE status IN ('pending', 'in_progress');

CREATE TABLE IF NOT EXISTS delivery_attempts (
  id          SERIAL PRIMARY KEY,
  delivery_id INT NOT NULL REFERENCES deliveries(id),
  attempt_no  INT NOT NULL,
  status_code INT,
  error       TEXT,
  duration_ms INT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS delivery_attempts_delivery_idx ON delivery_attempts (delivery_id);
