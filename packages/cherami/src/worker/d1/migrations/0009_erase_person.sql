-- Erasing one person at the host's request. Expand-only: no existing table changes.
-- Timestamps are Unix epoch milliseconds.

-- Refuses sign-in tokens issued up to erased_at, for a hash of the host user ID (never the ID
-- itself). Rows are kept only until the last of those tokens would have expired.
CREATE TABLE erased_people (
  person_hash TEXT PRIMARY KEY,
  erased_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX erased_people_expiry ON erased_people (expires_at);

-- Image files (their random storage keys) still to delete after their records are gone.
CREATE TABLE erased_files (
  id TEXT PRIMARY KEY
);

-- SQLite gives a deleted last row's id to the next one. The highest ids at the latest erase or
-- comment deletion, so a request or a link still naming a deleted person, post or comment never lands
-- on somebody else's.
CREATE TABLE erased_ids (
  kind TEXT PRIMARY KEY CHECK (kind IN ('user', 'post', 'comment')),
  last_id INTEGER NOT NULL
);
