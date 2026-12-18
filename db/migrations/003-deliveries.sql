-- Migration 003: delivery state, attempt logs, and no duplicate endpoint URLs (feature 3).
-- For databases that already have users, api_keys, endpoints and events (your dev branch).
-- A fresh database built from db/schema.sql already includes all of this.
-- Safe to run twice.

-- 1. Remove duplicate URLs per user BEFORE adding the unique index, or the index fails.
--    This keeps the OLDEST endpoint of each duplicate group and deletes the rest.
--    Look first:  SELECT user_id, url, count(*) FROM endpoints GROUP BY 1, 2 HAVING count(*) > 1;
--    Safe here because no deliveries exist yet. Don't copy this DELETE into later migrations.
DELETE FROM endpoints e
USING endpoints keep
WHERE e.user_id = keep.user_id
  AND e.url = keep.url
  AND e.id > keep.id;

CREATE UNIQUE INDEX IF NOT EXISTS endpoints_user_url_idx ON endpoints (user_id, url);

-- 2. One row = one event going to one endpoint.
CREATE TABLE IF NOT EXISTS deliveries (
  id               SERIAL PRIMARY KEY,
  event_id         INT NOT NULL REFERENCES events(id),
  endpoint_id      INT NOT NULL REFERENCES endpoints(id),
  status           TEXT NOT NULL DEFAULT 'pending'
                   CHECK (status IN ('pending', 'in_progress', 'delivered', 'failed')),
  attempts         INT NOT NULL DEFAULT 0,
  next_attempt_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  locked_until     TIMESTAMPTZ,            -- the lease: set while a worker holds the row
  last_status_code INT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (event_id, endpoint_id)
);

-- The worker's question is "which unfinished rows are due?", so index only those.
CREATE INDEX IF NOT EXISTS deliveries_due_idx
  ON deliveries (next_attempt_at) WHERE status IN ('pending', 'in_progress');

-- 3. The log: one row per try.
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
