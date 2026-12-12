-- Relay schema: full setup for a NEW, empty database (e.g. production).
-- Run once:  psql "$DATABASE_URL" -f schema.sql
-- Reconstructed from server.js, not dumped from Neon. Compare it with your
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
