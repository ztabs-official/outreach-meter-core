CREATE TABLE browser_sessions (
  id TEXT PRIMARY KEY,
  identity_hash TEXT NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX browser_expiry ON browser_sessions(expires);

CREATE TABLE login_attempts (
  source TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX login_expiry ON login_attempts(expires);
