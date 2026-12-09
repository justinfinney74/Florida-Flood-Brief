-- Client-facing shareable property briefs (TASK-QUEUE #9)
CREATE TABLE IF NOT EXISTS brief_shares (
  id TEXT PRIMARY KEY,
  search_id TEXT,
  address TEXT NOT NULL,
  report_json TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS brief_shares_created_at_idx ON brief_shares (created_at DESC);
