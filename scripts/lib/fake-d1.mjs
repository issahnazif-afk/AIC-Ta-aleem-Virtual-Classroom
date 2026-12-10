// A small stand-in for a Cloudflare D1 binding, on Node's built-in SQLite (node:sqlite), so the Worker can be run
// offline against a local database: prepare(sql).bind(...).first() / .all() / .run(), and batch().
// Used by scripts/check-hifz-api.mjs (and the screenshot harness). Never touches the real D1.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';

const val = (v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v);
const plain = (row) => (row ? { ...row } : null);

export function fakeD1(schemaFiles = [], file = ':memory:') {
  const db = new DatabaseSync(file);
  for (const f of schemaFiles) db.exec(fs.readFileSync(f, 'utf8'));
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a.map(val)),
    async first(col) { const r = plain(db.prepare(sql).get(...args)); return col ? r?.[col] ?? null : r; },
    async all() { return { results: db.prepare(sql).all(...args).map(plain), success: true, meta: {} }; },
    async run() { const r = db.prepare(sql).run(...args); return { success: true, meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; },
  });
  return {
    db,
    prepare: (sql) => stmt(sql),
    async batch(list) { const out = []; for (const s of list) out.push(await s.run()); return out; },
    exec: (sql) => db.exec(sql),
  };
}
