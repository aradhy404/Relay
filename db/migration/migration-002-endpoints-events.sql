-- Migration 002: adds the endpoints and events tables (feature 2).
-- For databases that already have users and api_keys, such as your dev branch.
-- A fresh database built from schema.sql already includes these.
-- Safe to run twice (IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS endpoints (
  id             SERIAL PRIMARY KEY,
  user_id        INT NOT NULL REFERENCES users(id),
  url            TEXT NOT NULL,
  signing_secret TEXT NOT NULL,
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
