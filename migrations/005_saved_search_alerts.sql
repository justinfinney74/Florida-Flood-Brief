-- Saved-search alerts when ownership/tax records change (TASK-QUEUE #11)
CREATE TABLE IF NOT EXISTS saved_search_watches (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  address_key TEXT NOT NULL,
  address_display TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  last_notified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS saved_search_watches_email_idx ON saved_search_watches (email);
CREATE INDEX IF NOT EXISTS saved_search_watches_address_key_idx ON saved_search_watches (address_key);
