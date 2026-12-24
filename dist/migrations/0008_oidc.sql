-- Only one sign-in mode can own a store. NULL means it hasn't been claimed yet.
CREATE TABLE cherami_auth_store (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  binding TEXT
);
INSERT INTO cherami_auth_store (id) VALUES (1);

CREATE TABLE oidc_transactions (
  browser_hash TEXT PRIMARY KEY,
  state TEXT NOT NULL,
  nonce TEXT NOT NULL,
  pkce_verifier TEXT NOT NULL,
  return_to TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX oidc_transactions_expiry ON oidc_transactions (expires_at);
