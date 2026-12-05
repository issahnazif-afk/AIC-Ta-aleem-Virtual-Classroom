// Lists every picture the story books need, for the illustrator: node scripts/storybooks/prompts.mjs out.json [storyId]
// Each item is { key: '<story>/cover' | '<story>/p01', prompt, cast, empty, blur }:
//   cast   the narrator characters in the picture (their reference portraits keep them looking the same)
//   empty  the picture must show no one at all (the pages where the Prophet ﷺ speaks or is present): any face found → rejected
//   blur   a historical page in a story of the Prophet ﷺ or the Companions: every face found is blurred
import { writeFileSync } from 'node:fs';
import { STORIES, picText } from '../../src/lib/storybooks/books.mjs';

const [out = 'prompts.json', only] = process.argv.slice(2);
const items = [];
for (const s of STORIES) {
  if (only && s.id !== only) continue;
  const add = (key, pic) => {
    const cast = [...pic.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
    const empty = /\bno people\b/.test(pic);
    items.push({ key: `${s.id}/${key}`, prompt: picText(pic), cast, empty, blur: !empty && !cast.length && s.series !== 'righteous' });
  };
  add('cover', s.cover.pic);
  s.pages.forEach((p, i) => add(`p${String(i + 1).padStart(2, '0')}`, p.pic));
}
writeFileSync(out, JSON.stringify(items, null, 1));
console.log(items.length, 'pictures ->', out, '·', items.filter((i) => i.empty).length, 'empty ·', items.filter((i) => i.blur).length, 'blur');
