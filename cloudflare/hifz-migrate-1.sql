-- Hifz Halqa phase 1, for a D1 made from hifz-schema.sql before phase 1 (the live taaleem-hifz). Run once:
--   npx wrangler d1 execute taaleem-hifz --remote --file cloudflare/hifz-migrate-1.sql
-- (then the phase 1 lines at the end of hifz-schema.sql: person and the indexes, which are safe to run again)
ALTER TABLE exam_tap ADD COLUMN rule TEXT;
