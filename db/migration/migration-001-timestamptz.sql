-- Migration 001: created_at columns from TIMESTAMP to TIMESTAMPTZ.
-- For databases created BEFORE this fix (your dev branch already has it applied).
-- A fresh database built from schema.sql does not need this.
--
-- Why: a bare TIMESTAMP has no zone, so the pg driver read the stored UTC
-- clock time as local time and /me was off by the machine's offset (5h30m on IST).
--
-- The check makes it safe to run twice. Without it, a second run would
-- reinterpret already-correct values and shift them.

DO $$
BEGIN
  IF (SELECT data_type FROM information_schema.columns
      WHERE table_name = 'users' AND column_name = 'created_at')
     = 'timestamp without time zone' THEN
    ALTER TABLE users
      ALTER COLUMN created_at TYPE TIMESTAMPTZ
      USING created_at AT TIME ZONE 'UTC';
  END IF;

  IF (SELECT data_type FROM information_schema.columns
      WHERE table_name = 'api_keys' AND column_name = 'created_at')
     = 'timestamp without time zone' THEN
    ALTER TABLE api_keys
      ALTER COLUMN created_at TYPE TIMESTAMPTZ
      USING created_at AT TIME ZONE 'UTC';
  END IF;
END $$;
