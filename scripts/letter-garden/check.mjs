// Checks the Letter Garden's rounds (src/lib/letter-garden/rules.mjs): 4,000 rounds of each game, the right answer
// always among the choices, every clip a round plays exists in public/audio/voice, every model in public/letter-garden/m.
//   node scripts/letter-garden/check.mjs
import fs from 'node:fs';
import { LETTERS, alpacaRound, kittyRound, puppyRound, stoneRound, say, allLines, PRAISE } from '../../src/lib/letter-garden/rules.mjs';
const root = new URL('../../', import.meta.url), bad = [];
const clip = (n) => fs.existsSync(new URL(`public/audio/voice/${n}.mp3`, root)) || bad.push(`missing clip ${n}`);
const clips = (parts) => parts.forEach((p) => typeof p !== 'string' && clip(p.clip));
PRAISE.forEach(clip);
for (let k = 0; k < 4000; k++) {
  const a = alpacaRound(Math.random); if (!a.opts.includes(a.T) || new Set(a.opts).size !== 4) bad.push('rabbit round'); clips(say.alpaca.ask(a.T));
  const f = kittyRound(Math.random); if (!f.order.includes(f.target) || f.L.file === 'alif') bad.push('frog round'); for (const v of f.order) clip(`s-${f.L.file}-${v}`);
  const c = puppyRound(Math.random); if (c.letters.filter((x) => x === c.T.letter).length !== c.need || c.letters.length !== 7) bad.push('chicken round');
  const s = stoneRound(Math.random); if (!s.opts.includes(s.next) || new Set(s.opts).size !== 3 || s.next.i !== s.seq[4].i + 1) bad.push('stone round');
}
LETTERS.forEach((L) => clip(`n-${L.file}`));
for (const m of ['alpaca', 'cat', 'pug', 'fox', 'carrot', 'lilypad', 'rock', 'house1', 'house2', 'house3', 'windmill', 'gazebo', 'well', 'signpost', 'fence', 'mountain', 'tree', 'pine', 'bush', 'flowers', 'flowergroup', 'grass', 'mushroom', 'stump'])
  fs.existsSync(new URL(`public/letter-garden/m/${m}.glb`, root)) || bad.push(`missing model ${m}`);
const u = [...new Set(bad)];
console.log(`Letter Garden: 16000 rounds, ${allLines().length} Sheikh lines. ${u.length ? u.join('\n') : 'No problems found.'}`);
process.exit(u.length ? 1 : 0);
