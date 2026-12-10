// The Sheikh's prayer-visit lines, for the VoxCPM2 recorder with his voice (the same as his other lines):
//   npm run build && node scripts/voice/prayer-list.mjs          → scripts/voice/prayer-lines.json
//   python scripts/voice/voxcpm_lines.py scripts/voice/prayer-lines.json scripts/voice/refs/sheikh.wav public/voice/prayer
//   node scripts/voice/prayer-list.mjs --clips                   → public/voice/prayer/clips.json (the clips there)
// Activities: the classroom's (CLASSROOM below) and every page's, read from the built site (dist/) with the rules the
// page itself uses (src/lib/prayer/activity.mjs), so what is shown and what is said are always the same words.
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { niceActivity, slug, spoken } from '../../src/lib/prayer/activity.mjs';
import { forVoice } from './voxcpm-say.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const OUT = join(ROOT, 'public/voice/prayer');

if (process.argv.includes('--clips')) {
  const clips = readdirSync(OUT).filter((f) => f.endsWith('.mp3')).map((f) => f.slice(0, -4)).sort();
  writeFileSync(join(OUT, 'clips.json'), JSON.stringify({ clips }));
  console.log(`${clips.length} clips listed in public/voice/prayer/clips.json`);
  process.exit(0);
}

// the classroom's activities (src/pages/index.astro sets html[data-activity] to the activity's title)
const CLASSROOM = ["Learn Qur'an with the Sheikh", "My Qur'an", 'Hifz test', 'Follow my recitation', 'Mujawwadah', 'Recite',
  'Tajweed with the Sheikh', 'Alif Ba', 'Story Time', 'Reading Library', 'Tawheed', 'Stories of the Prophets', 'My Books',
  'Sunnah of the Day', 'Our Prophet ﷺ', 'Special Days', 'Arabic Letter Detective', 'Build the Ayah', 'Match the Deen',
  'Journey to Knowledge', 'Salah Master', 'Akhlaq Heroes', 'Makkah to Madinah', 'To the masjid for Tarawih', 'Leaderboards',
  'Letter Garden', 'Twin Doors', 'City of Lanterns', "Ta'aleem Adventure", 'Noor Trail', 'The Seerah Quest', 'Guardians of Light',
  "Qur'an", 'Arabic', 'Seerah', 'Hadith', 'Akhlaq', "Du'a & Salah", 'the Letter Garden', 'Story Books', "reading the Qur'an"];

const acts = new Map();   // slug → words shown
const add = (a) => { if (a && !acts.has(slug(a))) acts.set(slug(a), a); };
CLASSROOM.forEach((a) => add(niceActivity(a)));
const dec = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&').replace(/&quot;/g, '"');
const dist = join(ROOT, 'dist');
if (!existsSync(dist)) { console.error('Build the site first (npm run build): the page names are read from dist/.'); process.exit(1); }
(function walk(d) {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) { walk(p); continue; }
    if (!f.endsWith('.html')) continue;
    const h = readFileSync(p, 'utf8');
    const given = /const activity = "((?:[^"\\]|\\.)*)";\s*window.__prayerActivity/.exec(h);
    if (!given) continue;   // no prayer visit on this page
    const title = dec(/<title>([^<]*)<\/title>/.exec(h)?.[1] ?? '');
    const path = '/' + p.slice(dist.length + 1).replace(/\\/g, '/').replace(/index\.html$/, '');
    add(niceActivity(dec(given[1]) || title.split('|')[0], path));
  }
})(dist);

const line = (key, text) => ({ key, parts: [{ text: forVoice(spoken(text)) }] });
// the lines every visit needs first, then the activities (the Mushaf's 604 pages last): a visit plays what is there
const order = (k) => (k.startsWith('mushaf-page-') ? 3 : k.startsWith('surah-') || k.startsWith('the-letter-') ? 2 : 1);
const lines = [
  line('salam', 'Assalamu alaykum!'),
  line('enjoying', 'I know you are enjoying what you are doing,'),
  line('connect', 'but it is time to connect with Allah.'),
  line('p-fajr', 'Time for Salaatul Fajr.'), line('p-dhuhr', 'Time for Salaatudh Dhuhr.'), line('p-asr', 'Time for Salaatul Asr.'),
  line('p-maghrib', 'Time for Salaatul Maghrib.'), line('p-isha', 'Time for Salaatul Ishaa.'),
  line('lock', "Ta'aleem will open again ten minutes after the iqaamah. Go and pray, and I will be right here when you come back."),
  line('back', 'Welcome back! May Allah accept your prayer.'),
  ...[...acts].sort((x, y) => order(x[0]) - order(y[0])).map(([k, a]) => line(`act-${k}`, `I know you are enjoying ${a},`)),
];
writeFileSync(join(ROOT, 'scripts/voice/prayer-lines.json'), JSON.stringify(lines, null, 1));
console.log(`${lines.length} lines (${acts.size} activities) → scripts/voice/prayer-lines.json`);
