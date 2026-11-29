// Before publishing to Cloudflare: files over 24 MiB in the given folder (default dist/) are cut into parts
// (name.part0, name.part1 …) with a name.parts.json beside them, and the original removed. cloudflare/worker.js
// joins them again when /models/<name> is asked for. Usage: node scripts/split-large.mjs [dist]
import fs from 'node:fs';
import path from 'node:path';
const root = process.argv[2] ?? 'dist';
const LIMIT = 24 * 1024 * 1024;
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
for (const f of walk(root)) {
  const size = fs.statSync(f).size;
  if (size <= LIMIT) continue;
  if (!f.split(path.sep).includes('models')) { console.error(`too large and not a model, left as it is: ${f}`); process.exitCode = 1; continue; }
  const buf = fs.readFileSync(f), parts = [];
  for (let i = 0, k = 0; i < size; i += LIMIT, k++) {
    const name = `${path.basename(f)}.part${k}`;
    fs.writeFileSync(path.join(path.dirname(f), name), buf.subarray(i, i + LIMIT));
    parts.push(name);
  }
  fs.writeFileSync(`${f}.parts.json`, JSON.stringify({ parts, size, type: 'application/octet-stream' }));
  fs.rmSync(f);
  console.log(`split ${f} (${(size / 1e6).toFixed(1)} MB) into ${parts.length} parts`);
}
