-- Hifz Halqa phase 1c (joining by oneself: the request, the automated pre-assessment, automatic placement), for the
-- live taaleem-hifz made before it. Run once:
--   npx wrangler d1 execute taaleem-hifz --remote --file cloudflare/hifz-migrate-3.sql
-- member.ear: the member's own listener for the daily parts (sheikh-h | sheikh | base | none; null = sheikh).
-- request: one row per request to join, with its pre-assessment (see hifz-schema.sql).
-- Settings (rows in settings, changed by the head on /teach/; the defaults hold without them):
--   enrol.autoApprove  {"on": false}   approve a finished assessment whose reading passed at once
--   enrol.sectionMax   15              the most students a section (halqa) takes before a new one is suggested
ALTER TABLE member ADD COLUMN ear TEXT;
CREATE TABLE IF NOT EXISTS request (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  learner TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('child', 'adult')),
  name TEXT,
  level INTEGER,
  age_band TEXT,
  gender TEXT,
  listener TEXT NOT NULL DEFAULT 'sheikh',
  days INTEGER NOT NULL DEFAULT 5,
  claim TEXT NOT NULL DEFAULT 'none',
  direction TEXT NOT NULL DEFAULT 'unsure',
  parent TEXT,
  status TEXT NOT NULL DEFAULT 'assessing',
  assessment_json TEXT,
  start_juz INTEGER,
  section TEXT,
  reason TEXT,
  created TEXT NOT NULL DEFAULT (datetime('now')),
  decided TEXT,
  decided_by TEXT
);
CREATE INDEX IF NOT EXISTS request_status ON request (status, id);
CREATE UNIQUE INDEX IF NOT EXISTS request_open ON request (learner) WHERE status IN ('assessing', 'pending');
CREATE INDEX IF NOT EXISTS request_learner ON request (learner, id);
INSERT OR IGNORE INTO settings (key, json, updated_by) VALUES ('enrol.autoApprove', '{"on":false}', 'issah_nazif');
INSERT OR IGNORE INTO settings (key, json, updated_by) VALUES ('enrol.sectionMax', '15', 'issah_nazif');
