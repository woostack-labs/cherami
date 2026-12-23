-- Erasing one person at the host's request. Expand-only: no existing table changes. The same schema
-- as the SQLite migration with this number (../../d1/migrations), without its erased_ids table:
-- Postgres never gives a deleted row's id to a new one.
-- Timestamps are Unix epoch milliseconds.

-- Refuses sign-in tokens issued up to erased_at, for a hash of the host user ID (never the ID
-- itself). Rows are kept only until the last of those tokens would have expired.
CREATE TABLE erased_people (
  person_hash TEXT PRIMARY KEY,
  erased_at BIGINT NOT NULL,
  expires_at BIGINT NOT NULL
);
CREATE INDEX erased_people_expiry ON erased_people (expires_at);

-- Image files (their random storage keys) still to delete after their records are gone.
CREATE TABLE erased_files (
  id TEXT PRIMARY KEY
);
