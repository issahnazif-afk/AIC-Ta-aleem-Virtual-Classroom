// The Sheikh's assessment and plan in the Alif Ba class (src/lib/alif-class/assess.mjs), run by alif-class-check.mjs.
import { page } from '../../src/lib/alif-class/content.mjs';
import { classState, recordItem, weakest, assessPage, makePlan, nextStep, finishStep, focusWeights, logSession } from '../../src/lib/alif-class/assess.mjs';
import { allLines, L, pctLine } from '../../src/lib/alif-class/lines.mjs';

export async function run(ok) {
  // a student who reads the kes-ra as a dom-ma, and ث as س
  const progress = {};
  const st = classState(progress);
  ok(progress.alifClass === st && st.v === 1, 'the class state lives in progress.alifClass');
  const items = page(4, 'sounds', { seed: 2, size: 28 });
  const results = items.map((item) => {
    const t = item.toks[0];
    const marks = item.toks.map((_, i) => ({ i, ok: true }));
    if (t.v === 'i') marks[0] = { i: 0, ok: false, kind: 'haraka', as: { ...t, v: 'u' } };
    else if (t.k === 'tha') marks[0] = { i: 0, ok: false, kind: 'letter', as: { ...t, k: 'sin' } };
    return { item, marks };
  });
  for (const r of results) recordItem(st, r.item, r.marks);
  const w = weakest(st);
  ok(w.signs[0] === 'i', `the kes-ra is the hardest sign (${w.signs})`);
  ok(st.mix['i>u'] > 0, 'kes-ra read as dom-ma is remembered');
  const a = assessPage(results, { lessonSigns: ['a', 'i', 'u'] });
  ok(a.pct < 100 && a.say[0][1] === pctLine(a.pct), 'the assessment starts with how much was right');
  ok(a.say.some(([k, t]) => k === 'en' && /kes-ra/.test(t)), 'the Sheikh names the hard sign');
  ok(a.say.some(([k, t]) => k === 'en' && /kes-ra as a dom-ma/.test(t)), 'the Sheikh says what it was read as');
  const lines = new Set(allLines());
  for (const [k, t] of a.say) if (k === 'en') ok(lines.has(t), `the Sheikh has this line recorded: ${t}`);
  const allRight = assessPage(results.map((r) => ({ item: r.item, marks: r.item.toks.map((_, i) => ({ i, ok: true })) })));
  ok(allRight.pct === 100 && allRight.say.some(([, t]) => t === L.allRight), 'all right: he says so');

  // the plan
  const plan = makePlan({ lesson: 4, parts: ['sounds', 'rows', 'words'], letters: a.letters, signs: a.signs, pace: 'short' });
  ok(plan.steps.length >= 3 && plan.steps[plan.steps.length - 1].mode === 'free', 'the plan ends with free reading');
  ok(plan.steps[0].mode === 'teach' && plan.steps[0].focus.signs?.[0] === 'i', 'the plan starts by learning the hard sign');
  ok(lines.has(plan.say[0][1]), 'the plan line is recorded');
  const s1 = nextStep(plan);
  ok(s1 === plan.steps[0], 'the next step is the first');
  finishStep(plan, s1);
  ok(nextStep(plan) === plan.steps[1], 'then the second');
  let done = false; for (const s of plan.steps) done = finishStep(plan, s);
  ok(done && !nextStep(plan), 'the plan can be finished');
  const fw = focusWeights(st, { signs: ['i'] });
  ok(fw.signWeights.i === 6, 'a step brings its sign up most');
  let iCount = 0; for (let s = 1; s <= 5; s++) iCount += page(4, 'rows', { seed: s, ...fw }).flatMap((x) => x.toks).filter((t) => t.v === 'i').length;
  let base = 0; for (let s = 1; s <= 5; s++) base += page(4, 'rows', { seed: s }).flatMap((x) => x.toks).filter((t) => t.v === 'i').length;
  ok(iCount > base * 1.5, `focused rows have more kes-ra (${iCount} vs ${base})`);
  for (let i = 0; i < 70; i++) logSession(st, { at: i });
  ok(st.sessions.length === 60 && st.sessions[59].at === 69, 'only the last 60 sessions are kept');
  // a carrier alif (أَبْ) is not counted
  const sk = page(5, 'sounds', { seed: 3, size: 28 }).find((x) => x.toks[0].carrier);
  const st2 = classState({});
  recordItem(st2, sk, sk.toks.map((_, i) => ({ i, ok: true })));
  ok(!st2.letters.alif || sk.toks[1].k === 'alif', 'the alif that carries a sukun or shadda is not counted');
  ok(allLines().length > 60, `the Sheikh's lines are listed (${allLines().length})`);
}
