-- Search audit log for client accountability (TASK-QUEUE #13)
CREATE TABLE IF NOT EXISTS search_audit (
  id TEXT PRIMARY KEY,
  search_id TEXT,
  address TEXT NOT NULL,
  region_code TEXT,
  county TEXT,
  pulled_json TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS search_audit_created_at_idx ON search_audit (created_at DESC);
