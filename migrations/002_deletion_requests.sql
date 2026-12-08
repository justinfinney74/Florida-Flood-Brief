-- Privacy Policy: visitor deletion requests + audit trail
CREATE TABLE IF NOT EXISTS deletion_requests (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  name TEXT,
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'completed',
  leads_deleted INTEGER NOT NULL DEFAULT 0,
  searches_updated INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS deletion_requests_email_idx ON deletion_requests (email);
CREATE INDEX IF NOT EXISTS deletion_requests_created_at_idx ON deletion_requests (created_at DESC);
