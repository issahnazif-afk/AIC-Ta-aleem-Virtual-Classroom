-- Ta'aleem plans: requests from the Plans page (waitlist for Plus / Family / Masjid, free access, sponsors).
-- Apply: npx wrangler d1 execute taaleem-plans --remote --file cloudflare/schema.sql
CREATE TABLE IF NOT EXISTS requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,              -- waitlist | free | sponsor | masjid
  plan TEXT,                       -- plus | family | halaqah | madrasah | institution
  billing TEXT,                    -- monthly | yearly
  name TEXT NOT NULL,
  email TEXT NOT NULL COLLATE NOCASE,
  org TEXT,                        -- masjid / school name
  size INTEGER,                    -- learners or students
  note TEXT,
  status TEXT NOT NULL DEFAULT 'new',
  created TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS requests_kind ON requests (kind, created);
CREATE TABLE IF NOT EXISTS hits (ip TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS hits_ip ON hits (ip, at);
