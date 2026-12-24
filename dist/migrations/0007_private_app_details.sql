-- Transient app draft handoffs, and separately the details explicitly attached to a post.
-- All expiry times are Unix epoch milliseconds. Null fields mark a consumed handoff.
CREATE TABLE feedback_draft_stage (
  board_url TEXT NOT NULL,
  launch_id TEXT NOT NULL,
  subject TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  fields TEXT,
  PRIMARY KEY (board_url, launch_id)
);
CREATE INDEX feedback_draft_stage_expiry ON feedback_draft_stage (expires_at);

CREATE TABLE post_app_details (
  post_id INTEGER NOT NULL PRIMARY KEY REFERENCES posts (id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  fields TEXT NOT NULL
) WITHOUT ROWID;
CREATE INDEX post_app_details_expiry ON post_app_details (expires_at);
