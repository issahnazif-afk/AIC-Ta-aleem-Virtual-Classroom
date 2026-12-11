-- Ta'aleem Hifz Halqa records (D1 database taaleem-hifz, Worker binding HIFZ).
-- Apply: npx wrangler d1 execute taaleem-hifz --remote --file cloudflare/hifz-schema.sql
-- People are named only by username: learner = 'c:<user>' (child) or 'a:<user>' (adult); staff = their Staff-tab
-- username. Names, passwords and families stay in the Apps Script Sheet. No audio is ever stored.
-- Settings (rubric, limits) are rows in `settings`, filled by the head, not written in this file.

CREATE TABLE IF NOT EXISTS halqa (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  audience TEXT NOT NULL CHECK (audience IN ('children', 'adults')),
  gender TEXT,                          -- m | f | mixed
  ustadh_id TEXT NOT NULL,              -- Staff username
  org TEXT,                             -- masjid / school (the Classes plan)
  settings_json TEXT NOT NULL DEFAULT '{}',   -- { listener: 'sheikh' (default) | 'ustadh' }: who hears the daily parts
  created TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS member (
  halqa_id TEXT NOT NULL REFERENCES halqa (id),
  learner TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',   -- active | paused | left | placement
  start_variant TEXT,                      -- where memorisation starts (e.g. from Juz 30 back)
  band TEXT,                               -- placement band
  days_per_week INTEGER,
  consent_by TEXT,                         -- parent username, for a child
  ustadh_hears INTEGER NOT NULL DEFAULT 0, -- 1: the Ustadh steps in and hears this student himself (in a Sheikh halqa)
  ear TEXT,                                -- the member's own listener for the daily parts: sheikh-h | sheikh | base | none (null: sheikh)
  joined TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (halqa_id, learner)
);
CREATE INDEX IF NOT EXISTS member_learner ON member (learner);

-- one row per learner: bitsets over the 6236 ayahs (or the 604 pages for page_last_rev)
CREATE TABLE IF NOT EXISTS hifz_map (
  learner TEXT PRIMARY KEY,
  sabaq BLOB,
  heard BLOB,
  confirmed BLOB,
  weak BLOB,
  certified BLOB,
  page_last_rev BLOB,
  updated TEXT NOT NULL DEFAULT (datetime('now'))
);

-- every version of a learner's plan (sabaq size, sabqi window, manzil rotation)
CREATE TABLE IF NOT EXISTS plan (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  learner TEXT NOT NULL,
  set_by TEXT NOT NULL,
  json TEXT NOT NULL,
  reason TEXT,
  created TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS plan_learner ON plan (learner, id);

-- daily parts, the weekly 'ard and placement
CREATE TABLE IF NOT EXISTS lesson (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  learner TEXT NOT NULL,
  day TEXT NOT NULL,                    -- yyyy-mm-dd
  part TEXT NOT NULL,                   -- sabaq | sabqi | manzil | ard | placement
  range_from TEXT NOT NULL,             -- s:a
  range_to TEXT NOT NULL,
  heard_by TEXT,                        -- 'ai' or a Staff username
  listener TEXT,                        -- sheikh | sheikh-h | base
  ai_tally_json TEXT,
  verdict TEXT,                         -- pass (provisional, waiting for the Ustadh) | repeat | confirmed | sent_back
  confirmed_by TEXT,                    -- 'sheikh' (the Sheikh listens for the halqa) or the Staff username who confirmed it
  errors_json TEXT,
  session_ref TEXT,                     -- the Session ID in the Apps Script log
  note TEXT,
  created TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS lesson_learner ON lesson (learner, day);

CREATE TABLE IF NOT EXISTS exam (
  id TEXT PRIMARY KEY,
  learner TEXT NOT NULL,
  type TEXT NOT NULL,                   -- juz | block | khatm | retention | mock
  scope TEXT NOT NULL,                  -- e.g. juz:30, ajza:26-30
  attempt INTEGER NOT NULL DEFAULT 1,
  mode TEXT,                            -- in-person | online | sheikh (run by the Sheikh; a human still signs any certificate)
  examiners TEXT,                       -- Staff usernames, comma separated
  questions_json TEXT,                  -- drawn by the Worker when the exam opens
  status TEXT NOT NULL DEFAULT 'scheduled',   -- scheduled | open | graded | void
  hifz REAL,
  tajweed REAL,
  adaa REAL,
  total REAL,
  band TEXT,
  ai_premark_json TEXT,
  integrity_json TEXT,
  created TEXT NOT NULL DEFAULT (datetime('now')),
  graded TEXT
);
CREATE INDEX IF NOT EXISTS exam_learner ON exam (learner, created);

CREATE TABLE IF NOT EXISTS exam_tap (
  exam_id TEXT NOT NULL REFERENCES exam (id),
  q INTEGER NOT NULL,
  kind TEXT NOT NULL,
  pos TEXT,
  t_ms INTEGER,
  rule TEXT                             -- the tajweed rule of a lahn khafi mark (counted once per question and rule)
);
CREATE INDEX IF NOT EXISTS exam_tap_exam ON exam_tap (exam_id, q);

CREATE TABLE IF NOT EXISTS certificate (
  code TEXT PRIMARY KEY,                -- random Crockford base32
  exam_id TEXT REFERENCES exam (id),
  learner TEXT,                         -- cleared when the account is deleted (row kept as 'withdrawn')
  title TEXT NOT NULL,
  scope TEXT NOT NULL,
  band TEXT NOT NULL,
  examiners TEXT NOT NULL,
  display_name TEXT,
  issued TEXT NOT NULL DEFAULT (datetime('now')),
  revoked INTEGER NOT NULL DEFAULT 0,
  reason TEXT
);
CREATE INDEX IF NOT EXISTS certificate_learner ON certificate (learner);

CREATE TABLE IF NOT EXISTS note (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  learner TEXT NOT NULL,
  author TEXT NOT NULL,
  visibility TEXT NOT NULL DEFAULT 'staff',   -- staff | learner | parent
  body TEXT NOT NULL,
  created TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS note_learner ON note (learner, id);

-- weak pages, mutashabihat, tajweed points to work on
CREATE TABLE IF NOT EXISTS list_item (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  learner TEXT NOT NULL,
  kind TEXT NOT NULL,                   -- weak | mutashabih | tajweed
  ref TEXT NOT NULL,
  note TEXT,
  resolved TEXT,
  created TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS list_item_learner ON list_item (learner, kind);

CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  who TEXT NOT NULL,
  action TEXT NOT NULL,
  target TEXT,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS audit_target ON audit (target, at);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  json TEXT NOT NULL,
  updated_by TEXT,
  updated TEXT NOT NULL DEFAULT (datetime('now'))
);

-- (a vault table was made in phase 0 for a secret handover that is no longer used; nothing reads it)

-- sign-ins the Apps Script's token-check confirmed: h = SHA-256 of the token, kept until min(expiry, 6 hours)
CREATE TABLE IF NOT EXISTS token_cache (
  h TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  until INTEGER NOT NULL
);

-- Phase 1: the short names the halqa shows. Learners: what the roster and certificates show (first name and last
-- initial by default, or what the parent chose), entered by the head; age_band u10 | 10-11 | 12-14 | 15+ | adult
-- (children under 10 see stars, not numbers). Staff: their name as they signed in (Staff tab), gender m | f for
-- Ustadh or Ustadha. id = 'c:<user>' | 'a:<user>' | 's:<staff user>'.
CREATE TABLE IF NOT EXISTS person (
  id TEXT PRIMARY KEY,
  name TEXT,
  age_band TEXT,
  gender TEXT,
  updated TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS lesson_part ON lesson (part, verdict);
CREATE INDEX IF NOT EXISTS exam_scope ON exam (learner, scope, status);
CREATE INDEX IF NOT EXISTS certificate_exam ON certificate (exam_id);
CREATE INDEX IF NOT EXISTS lesson_confirmed ON lesson (confirmed_by, day);

-- Phase 1c: joining by oneself. One row per request to join a halqa, with its automated pre-assessment. A learner has
-- at most one open request (assessing or pending). Students see their own row only, without staff names.
--   kind child | adult; age_band as in person; gender m | f; listener: the one chosen for the daily parts
--   (sheikh-h | sheikh | base | none); claim none | some | juz:N; direction: where they began memorising
--   (end | start | both | unsure); status assessing | pending | approved | declined |
--   withdrawn; assessment_json: the reading check, the juz tested, the sittings (no audio, numbers only);
--   start_juz: where new lessons begin; section: the suggested halqa id (or new:<audience>:<gender>), then the one
--   approved into; reason: a short reason for a decline, which the student sees; decided_by: a Staff username or
--   'auto' (Approve automatically)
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
