-- Hifz Halqa phase 1b (the Sheikh listens), for the live taaleem-hifz made before it. Run once:
--   npx wrangler d1 execute taaleem-hifz --remote --file cloudflare/hifz-migrate-2.sql
-- member.ustadh_hears: the Ustadh steps in for one student. lesson.confirmed_by: 'sheikh' or the Staff username.
-- Every existing halqa gets the Sheikh as its listener (the head's decision); the Ustadh can switch it in the Halqa tab.
ALTER TABLE member ADD COLUMN ustadh_hears INTEGER NOT NULL DEFAULT 0;
ALTER TABLE lesson ADD COLUMN confirmed_by TEXT;
-- a sabaq the Ustadh already confirmed at the 'ard keeps his name
UPDATE lesson SET confirmed_by = (SELECT l2.heard_by FROM lesson l2 WHERE l2.part = 'ard' AND l2.verdict = 'confirmed' AND l2.learner = lesson.learner
    AND (l2.note = 'Confirmed lesson ' || lesson.id OR l2.note LIKE 'Confirmed lesson ' || lesson.id || ':%') LIMIT 1)
  WHERE part = 'sabaq' AND verdict = 'confirmed' AND confirmed_by IS NULL;
UPDATE halqa SET settings_json = json_set(CASE WHEN json_valid(settings_json) THEN settings_json ELSE '{}' END, '$.listener', 'sheikh');
CREATE INDEX IF NOT EXISTS lesson_confirmed ON lesson (confirmed_by, day);
