-- Gamemaster accounts, invitations, and sessions (D-54, D-57).
-- Only these tables: room state, tokens, slots, and scores stay in Durable
-- Objects and are never written to D1. Times are Unix milliseconds.

CREATE TABLE accounts (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL CHECK (provider IN ('google', 'github')),
  provider_user_id TEXT NOT NULL,
  email TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_login_at INTEGER,
  UNIQUE (provider, provider_user_id)
);

-- Single-use invitation links; only the SHA-256 hash of the token is stored.
CREATE TABLE invitations (
  token_hash TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  redeemed_at INTEGER,
  account_id TEXT REFERENCES accounts (id) ON DELETE SET NULL
);

-- Sign-in sessions; the cookie holds a random id, D1 holds its SHA-256 hash.
CREATE TABLE sessions (
  id_hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE INDEX sessions_account_id ON sessions (account_id);
