// The "Reading without harakat" classroom (the room is src/components/TajweedRoom.astro, shared with the Tajweed
// classroom). The Sheikh teaches each lesson on the chalkboard (src/lib/harakat/course.mjs), works examples with the
// student (the line without harakat first, then with), practises on real āyāt without harakat (the answers from the
// Quranic Arabic Corpus, public/quran/data/harakat-practice.json), asks questions, and keeps a reading room of āyāt and
// hadith to read alone. A final test closes the course. Progress is kept on this device under opts.progKey.
//
//   startHarakat({ root, progKey, exit: { label, go }, start: { url, topic, do } })
import { site } from '../../quran/lib/url.mjs';
import { recitersFor, reciterFor, chooseReciter, clipFor, playClip, stopClips } from '../../quran/lib/rw-audio.mjs';
import { playWords, stopWords } from '../../quran/lib/word-audio.mjs';
import { getSpeechRecognition, tuneRecognition, preloadEngine } from '../../quran/lib/speech.mjs';
import { narrate, hush } from '../narration.mjs';
import { normalize } from '../recite.mjs';
import { PARTS, TOPICS, DRILLS, CASES, MOODS, WHY, VOICE, NOUNS, PREFIX, PREFIX_WHY, FORM_PAT, FORM_WHY, TWIN_OPTS, TWIN_WHY, HADITH, LINES as L } from './course.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shuffle = (a) => { const x = [...a]; for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };
const iso = (t) => t.replace(/[؀-ۿݐ-ݿࢠ-ࣿ](?:[؀-ۿݐ-ݿࢠ-ࣿ ،]*[؀-ۿݐ-ݿࢠ-ࣿ])?/g, (m) => '⁨' + m + '⁩');
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const hasAr = (t) => /[ء-ي]/.test(t);
const book = (t) => t.replace(/ٱ/g, 'ا');                            // books write the joining alif plainly
const HARAKA = /[ً-ْٰ]/g;
const bare = (t) => t.replace(HARAKA, '');
// only the ending: the vowel signs after the last letter of each word
const endingOnly = (w) => { const m = w.match(/^(.*?)([ً-ْ]*)$/); return bare(m[1]) + m[2]; };

let dataP = null;
const practiceData = () => (dataP ??= fetch(site('quran/data/harakat-practice.json')).then((r) => r.json()).catch(() => ({ ayahs: [], drills: {} })));

export function startHarakat({ root, progKey = 'ql-hrk', exit, start = {} }) {
  const q = (s) => root.querySelector(s);
  const board = q('[data-board]'), boardWrap = q('[data-board-wrap]'), paper = q('[data-paper]'), dock = q('[data-dock]');
  const sayEl = q('[data-say]'), sheikh = q('.sheikh');
  const room = q('.tjc'); room.dataset.aud = 'adult'; room.classList.add('hrk');
  const list = TOPICS;
  const audio = new Audio(); audio.preload = 'auto';

  // ── progress ──
  const prog = {
    get() { try { return { done: {}, final: null, read: 0, ...JSON.parse(localStorage.getItem(progKey) || '{}') }; } catch { return { done: {}, final: null, read: 0 }; } },
    set(f) { const p = this.get(); f(p); try { localStorage.setItem(progKey, JSON.stringify(p)); } catch {} },
  };

  // ── the Sheikh speaks ──
  let scene = 0, lastLine = '';
  function speak(text, mine = scene) {
    lastLine = text; sayEl.textContent = iso(text);
    return new Promise((resolve) => {
      if (mine !== scene) { resolve(false); return; }
      sheikh.dataset.state = 'speaking';
      let done = false;
      const end = () => { if (done) return; done = true; if (sheikh.dataset.state === 'speaking') sheikh.dataset.state = 'idle'; resolve(mine === scene); };
      narrate(text, { voice: 'sheikh', onEnd: end }).catch(end);
      setTimeout(end, 4000 + text.length * 90);
    });
  }
  q('[data-again]').addEventListener('click', () => lastLine && speak(lastLine));
  function newScene() { scene++; hush(); stopClips(); stopWords(); audio.pause(); stopListening(false); sheikh.dataset.state = 'idle'; return scene; }

  // ── the board ──
  function clearBoard() { board.replaceChildren(); boardWrap.hidden = false; paper.hidden = true; }
  function showPaper() { boardWrap.hidden = true; paper.hidden = false; paper.replaceChildren(); paper.scrollTop = 0; }
  function chalk(text, cls = 'en') {
    text = text.replace(/ـ(?![ًٌٍَُِّْٰ])/g, '');
    if (cls.includes('title-ar') || cls.includes('book')) text = book(text);
    const p = el('p', `chalk ${cls}`, text);
    if (cls.includes('title-ar') || cls.includes('book')) { p.dir = 'rtl'; p.lang = 'ar'; }
    const n = [...text].length, ar = p.dir === 'rtl';
    const dur = Math.min(4200, Math.max(500, n * (ar ? 80 : 45)));
    p.style.setProperty('--dur', `${dur}ms`); p.style.setProperty('--steps', String(Math.max(8, Math.round(n * 1.2))));
    p.classList.add('write'); board.append(p);
    p.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    return sleep(dur);
  }
  const dockSet = (...items) => dock.replaceChildren(...items.filter(Boolean));
  function btn(text, on, primary = false) { const b = el('button', `btn${primary ? ' btn-primary' : ''}`, text); b.type = 'button'; b.addEventListener('click', on); return b; }
  function chalkBtn(parts, on) {
    const b = el('button', 'chalk-btn'); b.type = 'button';
    for (const [cls, t] of parts) if (t != null) { const s = el('span', cls, cls === 'ar' ? book(t) : t); if (cls === 'opt' && hasAr(t) && !/[a-z]/i.test(t)) s.classList.add('ar-opt'); b.append(s); }
    b.addEventListener('click', on); return b;
  }
  function reciterPick() {
    const rs = recitersFor('hafs'); if (rs.length < 2) return null;
    const l = el('label', '', 'Reciter'); const s = el('select');
    for (const r of rs) s.append(new Option(r.name, r.id));
    s.value = reciterFor('hafs')?.id ?? rs[0].id;
    s.addEventListener('change', () => chooseReciter('hafs', s.value));
    l.append(s); return l;
  }
  const hear = async (k) => { stopWords(); const [s, a] = k.split(':').map(Number); return playClip(audio, await clipFor('hafs', reciterFor('hafs'), s, a)); };
  const hearWord = (k, w) => { audio.pause(); stopClips(); const [s, a] = k.split(':').map(Number); return playWords(s, a, w, w); };
  const exitBtn = () => exit && btn(`‹ ${exit.label}`, () => { newScene(); exit.go(); });
  const setUrl = (s) => { if (start.url) history.replaceState(null, '', s ? `?${s}` : location.pathname); };

  // ── the syllabus on the left, by part ──
  function syllabus(cur = -1) {
    q('[data-syl]').hidden = false;
    q('[data-syl-h]').textContent = 'Reading without harakat: the lessons';
    const done = prog.get().done;
    const items = [];
    for (const part of PARTS) {
      items.push(el('li', 'part', `${part.n} · ${part.en}`));
      list.forEach((t, i) => {
        if (t.part !== part.n) return;
        const li = el('li'), b = el('button'); b.type = 'button';
        if (done[t.id]) b.classList.add('ok');
        if (i === cur) b.setAttribute('aria-current', 'step');
        b.append(el('span', 'n', done[t.id] ? '✓' : String(i + 1)), el('span', '', t.en));
        b.addEventListener('click', () => teach(i));
        li.append(b); items.push(li);
      });
    }
    q('[data-topics]').replaceChildren(...items);
  }

  // ── 1 · home ──
  async function home() {
    const me = newScene(); setUrl(''); clearBoard(); syllabus();
    const p = prog.get(), n = list.filter((t) => p.done[t.id]).length;
    dockSet(exitBtn());
    chalk('ٱلْقِرَاءَةُ بِلَا حَرَكَاتٍ', 'title-ar');
    chalk('Reading without harakat', 'title-en');
    chalk('Sarf for the inside of the word, nahw for its end, and a method to read on your own.', 'en');
    const grid = el('div', 'chalk-btns');
    const next = list.findIndex((t) => !p.done[t.id]);
    const learn = chalkBtn([['ar', 'تَعَلَّمْ'], ['en', n ? 'Carry on learning' : 'Start the first lesson'], ['small', `${n} of ${list.length} lessons done`]], () => (next < 0 ? syllabusScene() : teach(next)));
    const bar = el('span', 'bar'); const bi = el('i'); bi.style.width = `${Math.round((n / list.length) * 100)}%`; bar.append(bi); learn.append(bar);
    grid.append(learn,
      chalkBtn([['ar', 'ٱلدُّرُوسُ'], ['en', 'All the lessons'], ['small', 'Five parts, from the key to the method']], () => syllabusScene()),
      chalkBtn([['ar', 'غُرْفَةُ ٱلْقِرَاءَةِ'], ['en', 'Reading room'], ['small', p.read ? `${p.read} lines read well` : 'Āyāt and hadith without harakat']], () => readingRoom()),
      chalkBtn([['ar', 'ٱلِٱخْتِبَارُ ٱلنِّهَائِيُّ'], ['en', 'Final test'], ['small', p.final != null ? `Your best: ${p.final}%` : 'Questions and practice from every lesson']], () => finalTest()));
    board.append(grid);
    await speak(L.welcome, me);
  }

  async function syllabusScene() {
    const me = newScene(); setUrl('do=learn'); clearBoard(); syllabus();
    dockSet(btn('‹ Back', home));
    chalk('ٱلدُّرُوسُ', 'title-ar');
    chalk('The lessons', 'title-en');
    const p = prog.get();
    for (const part of PARTS) {
      chalk(`${part.n} · ${part.en}`, 'en part-h');
      const grid = el('div', 'chalk-btns');
      list.forEach((t, i) => { if (t.part === part.n) grid.append(chalkBtn([['ar', t.ar], ['en', `${i + 1}. ${t.en}`], ['small', p.done[t.id] ? `Passed${p.done[t.id].score != null ? ` · ${p.done[t.id].score}%` : ''}` : 'Not yet']], () => teach(i))); });
      board.append(grid);
    }
    await speak(L.syllabus, me);
  }

  // ── 2 · a lesson on the board, then its worked examples ──
  async function teach(i) {
    const me = newScene(); const t = list[i];
    setUrl(`topic=${t.id}`); clearBoard(); syllabus(i);
    let paused = false, at = 0, finished = false;
    const pauseBtn = btn('Pause', () => { paused = !paused; pauseBtn.textContent = paused ? 'Continue' : 'Pause'; if (paused) hush(); else run(); });
    dockSet(btn('‹ Lessons', syllabusScene), pauseBtn, el('span', 'grow'), btn('Skip ›', () => { if (finished) return; finished = true; hush(); worked(0); }));
    await chalk(t.ar, 'title-ar');
    if (me !== scene) return;
    chalk(`${i + 1}. ${t.en}`, 'title-en');
    async function run() {
      while (at < t.points.length) {
        if (paused || finished || me !== scene) return;
        const [say, write] = t.points[at];
        const [ok] = await Promise.all([speak(say, me), chalk(write, `en bullet${hasAr(write) ? ' mixed' : ''}`)]);
        if (me !== scene || paused || finished || !ok) return;
        at++; await sleep(350);
      }
      if (finished) return; finished = true;
      worked(0);
    }
    // a worked example: the line bare, the student tries, then the harakat and how
    async function worked(k) {
      if (me !== scene) return;
      const w = (t.work ?? [])[k];
      if (!w) { after(); return; }
      hush(); clearBoard();
      chalk(`${i + 1}. ${t.en}`, 'title-en');
      chalk(`Example ${k + 1} of ${t.work.length}: read it without harakat`, 'en');
      await chalk(w.plain, 'book');
      if (me !== scene) return;
      dockSet(btn('‹ Lessons', syllabusScene), btn('Explain again', () => teach(i)), el('span', 'grow'),
        btn('Show the harakat', async () => {
          if (me !== scene) return;
          dockSet(btn('‹ Lessons', syllabusScene), btn('Explain again', () => teach(i)), el('span', 'grow'),
            btn(k + 1 < t.work.length ? 'Next example ›' : 'Go on ›', () => worked(k + 1), true));
          await chalk(w.voc, 'book voc');
          chalk(w.en, 'en small-en');
          await speak(w.how, me);
        }, true));
      if (k === 0) speak(L.tryIt, me);
    }
    function after() {
      if (me !== scene) return;
      hush();
      const back = [btn('‹ Lessons', syllabusScene), btn('Explain again', () => teach(i)), el('span', 'grow')];
      if (t.reading) dockSet(...back, btn('Questions', () => quiz(i)), btn('Reading room ›', () => readingRoom(), true));
      else if (t.drill) dockSet(...back, btn('Questions', () => quiz(i)), btn('Practise on the Qur’an ›', () => practise(i), true));
      else dockSet(...back, btn('Questions ›', () => quiz(i), true));
    }
    run();
  }

  // ── 3 · practice on the Qur'an: real āyāt without harakat ──
  function ayahLine(ay, { voc = false, focus = -1, also = -1, endings = false, tap = null } = {}) {
    const [, c, v] = ay;
    const p = el('p', 'ay book'); p.lang = 'ar'; p.dir = 'rtl';
    c.forEach((w, k) => {
      const text = voc ? book(v[k]) : endings ? book(endingOnly(v[k])) : w;
      const s = el(tap ? 'button' : 'span', [k === focus ? 'fw' : '', k === also ? 'fw2' : ''].filter(Boolean).join(' '), text);
      if (tap) { s.type = 'button'; s.addEventListener('click', () => tap(k)); }
      p.append(s, ' ');
    });
    return p;
  }
  // the answers to one practice item: { opts: [label], right: index, why }
  function answersFor(kind, it, ay) {
    const [, wi, ans, note] = it; const [, c, v] = ay;
    const pickOthers = (all, right, n = 2) => shuffle(all.filter((x) => x !== right)).slice(0, n);
    if (kind === 'twin') { const [w, r] = ans.split('|'); return { opts: TWIN_OPTS[w], right: Number(r), ar: true, why: TWIN_WHY[w][Number(r)] }; }
    if (kind === 'root') {
      const letters = [...bare(c[wi])].filter((x) => /[ء-ي]/.test(x));
      const subs = new Set();
      for (let a = 0; a < letters.length; a++) for (let b = a + 1; b < letters.length; b++) for (let d = b + 1; d < letters.length; d++) subs.add(letters[a] + letters[b] + letters[d]);
      subs.delete(ans);
      const opts = shuffle([ans, ...shuffle([...subs]).slice(0, 2)]).map((x) => [...x].join(' '));
      return { opts, right: opts.indexOf([...ans].join(' ')), ar: true };
    }
    const fromMap = (map, why) => { const keys = Object.keys(map); return { opts: keys.map((k) => map[k]), right: keys.indexOf(ans), why }; };
    if (kind === 'voice') return fromMap(VOICE);
    if (kind === 'noun') return fromMap(NOUNS, note && note !== 'I' ? `Form ${note}` : 'Form I');
    if (kind === 'prefix') return fromMap(PREFIX, ans === 'u' ? `Ḍammah: ${PREFIX_WHY[note] ?? ''}` : 'Fatḥah: a verb whose past does not have four letters');
    if (kind === 'mood') return fromMap(MOODS, note !== '' && note != null ? `Look at what comes before it: ${book(bare(c[note]) === bare(c[wi]) ? 'the lām joined to it' : c[note])}` : ans === 'ind' ? 'No particle changes it: marfūʿ' : '');
    if (kind.startsWith('case')) return fromMap(CASES, WHY[note] ?? '');
    if (kind === 'form') {
      const asp = ans[0], f = ans.slice(1), pats = FORM_PAT[asp];
      const others = pickOthers(Object.keys(pats), f);
      const keys = shuffle([f, ...others]);
      return { opts: keys.map((k) => `Form ${k}: ${book(pats[k])}`), right: keys.indexOf(f), why: `Form ${f}: ${FORM_WHY[f]}` };
    }
    // choose the reading: the right one and two others made by moving its vowels
    const right = ans, vs = new Set();
    const marks = ['َ', 'ُ', 'ِ'], tan = ['ً', 'ٌ', 'ٍ'];
    const chars = [...right];
    const idx = chars.map((ch, k) => (marks.includes(ch) || tan.includes(ch) ? k : -1)).filter((k) => k >= 0);
    for (const k of shuffle(idx)) {
      const set = marks.includes(chars[k]) ? marks : tan;
      for (const m of set) if (m !== chars[k]) { const x = [...chars]; x[k] = m; vs.add(x.join('')); }
      if (vs.size >= 6) break;
    }
    const opts = shuffle([right, ...shuffle([...vs]).slice(0, 2)]).map(book);
    return { opts, right: opts.indexOf(book(right)), ar: true };
  }
  // one practice item on the paper; resolves with true / false once the student has seen the harakat
  function drillItem(kind, it, ay, me, { label, quiz = false } = {}) {
    return new Promise((resolve) => {
      showPaper();
      const [k, , v] = ay; const wi = it[1];
      const A = answersFor(kind, it, ay);
      const cap = el('div', 'cap'); cap.append(el('span', '', `Sūrah ${k.replace(':', ', āyah ')}`), el('span', '', label ?? DRILLS[kind].title));
      const line = ayahLine(ay, { focus: wi, also: kind === 'mood' && it[3] !== '' && it[3] != null && it[3] !== wi ? Number(it[3]) : -1 });
      const qEl = el('p', 'hk-q', DRILLS[kind].ask);
      const grid = el('div', 'hk-opts'); const result = el('div', 'hk-res');
      const bs = A.opts.map((o, n) => {
        const b = el('button', `hk-opt${A.ar ? ' ar' : ''}`, o); b.type = 'button'; if (A.ar) { b.lang = 'ar'; b.dir = 'rtl'; }
        b.addEventListener('click', async () => {
          const ok = n === A.right;
          bs.forEach((x) => (x.disabled = true)); b.classList.add(ok ? 'right' : 'wrongpick'); if (!ok) bs[A.right].classList.add('right');
          line.replaceWith(ayahLine(ay, { voc: true, focus: wi }));
          const word = el('p', 'hk-word'); word.append(el('span', 'ar', book(v[wi])), A.why ? el('span', 'why', A.why) : '');
          word.querySelector('.ar').lang = 'ar';
          result.replaceChildren(word);
          dockSet(btn('▶ The word', () => hearWord(k, wi)), btn('▶ The āyah', () => hear(k)), reciterPick(), el('span', 'grow'), btn(quiz ? 'Next ›' : 'Next ›', () => resolve(ok), true));
          await speak(ok ? (quiz ? L.right : L.practiceRight) : (quiz ? L.wrong : L.practiceWrong), me);
        });
        return b;
      });
      grid.append(...bs);
      paper.append(cap, line, qEl, grid, result);
      speak(DRILLS[kind].ask, me);
    });
  }
  async function items(kind, n) {
    const d = await practiceData(); const pool = d.drills[kind] ?? [];
    return shuffle(pool).slice(0, n).map((it) => ({ it, ay: d.ayahs[it[0]] }));
  }
  async function practise(i) {
    const me = newScene(); const t = list[i];
    setUrl(`topic=${t.id}&do=practise`); syllabus(i);
    dockSet(btn('‹ Board', () => teach(i)));
    const set = await items(t.drill, 6);
    if (me !== scene) return;
    if (!set.length) { quiz(i); return; }
    await speak(L.toPractice, me);
    let right = 0;
    for (let k = 0; k < set.length; k++) {
      if (me !== scene) return;
      dockSet(btn('‹ Board', () => teach(i)), el('span', 'grow'), btn('Questions ›', () => quiz(i)));
      if (await drillItem(t.drill, set[k].it, set[k].ay, me, { label: `${DRILLS[t.drill].title} · ${k + 1} of ${set.length}` })) right++;
    }
    if (me !== scene) return;
    clearBoard();
    chalk(t.ar, 'title-ar');
    board.append(el('p', 'score', `${right} of ${set.length}`));
    dockSet(btn('‹ Board', () => teach(i)), btn('Practise again', () => practise(i)), el('span', 'grow'), btn('Questions ›', () => quiz(i), true));
  }

  // ── 4 · questions ──
  function askConcept(c, me, k, total) {
    clearBoard();
    chalk(`Question ${k} of ${total}`, 'title-en');
    chalk(c.q, hasAr(c.q) && !/[a-z]/i.test(c.q) ? 'book' : `en${hasAr(c.q) ? ' mixed' : ''}`);
    return new Promise((resolve) => {
      const grid = el('div', 'chalk-btns'); const bs = [];
      const right = c.o[c.a];
      for (const o of shuffle(c.o)) {
        const b = chalkBtn([['opt', book(o)]], () => {
          const ok = o === right;
          bs.forEach((x) => (x.disabled = true)); b.classList.add(ok ? 'right' : 'wrongpick'); if (!ok) bs.find((x) => x.dataset.o === right)?.classList.add('right');
          speak(ok ? L.right : L.wrong, me).then(() => sleep(400)).then(() => resolve(ok));
        });
        b.dataset.o = o; bs.push(b); grid.append(b);
      }
      board.append(grid);
      speak('Choose the right answer.', me);
    });
  }
  async function questionsFor(i, nConcept = 3, nDrill = 2) {
    const t = list[i], qs = shuffle(t.qs).slice(0, nConcept).map((c) => ({ type: 'concept', c }));
    if (t.drill) for (const x of await items(t.drill, nDrill)) qs.push({ type: 'drill', kind: t.drill, ...x });
    return qs;
  }
  async function runQuiz(qs, me) {
    let score = 0;
    for (let k = 0; k < qs.length; k++) {
      if (me !== scene) return null;
      const x = qs[k];
      const ok = x.type === 'concept' ? await askConcept(x.c, me, k + 1, qs.length) : await drillItem(x.kind, x.it, x.ay, me, { quiz: true, label: `Question ${k + 1} of ${qs.length}` });
      if (ok) score++;
    }
    return Math.round((score / qs.length) * 100);
  }
  async function quiz(i) {
    const me = newScene(); const t = list[i];
    setUrl(`topic=${t.id}&do=quiz`); syllabus(i);
    dockSet(btn('‹ Board', () => teach(i)));
    await speak(L.quizStart, me);
    const pct = await runQuiz(await questionsFor(i), me);
    if (pct == null || me !== scene) return;
    clearBoard();
    const pass = pct >= 70;
    chalk(t.ar, 'title-ar');
    board.append(el('p', 'score', `${pct}%`));
    if (pass) prog.set((p) => { p.done[t.id] = { score: Math.max(pct, p.done[t.id]?.score ?? 0) }; });
    syllabus(i);
    const allDone = list.every((x) => prog.get().done[x.id]);
    dockSet(btn('‹ Lessons', syllabusScene), btn('Explain again', () => teach(i)), btn('Questions again', () => quiz(i)), el('span', 'grow'),
      pass && i + 1 < list.length && btn('Next lesson ›', () => teach(i + 1), true),
      pass && allDone && btn('Final test ›', finalTest, true));
    await speak(!pass ? L.retry : allDone ? L.courseDone : L.passed, me);
  }
  async function finalTest() {
    const me = newScene(); setUrl('do=final'); syllabus();
    dockSet(btn('‹ Back', home));
    const concept = shuffle(list.flatMap((t) => shuffle(t.qs).slice(0, 1).map((c) => ({ type: 'concept', c })))).slice(0, 10);
    const kinds = shuffle([...new Set(list.map((t) => t.drill).filter(Boolean))]).slice(0, 6);
    const drill = [];
    for (const kind of kinds) for (const x of await items(kind, 1)) drill.push({ type: 'drill', kind, ...x });
    await speak(L.finalStart, me);
    const pct = await runQuiz(shuffle([...concept, ...drill]), me);
    if (pct == null || me !== scene) return;
    clearBoard();
    prog.set((p) => { p.final = Math.max(pct, p.final ?? 0); });
    chalk('ٱلْقِرَاءَةُ بِلَا حَرَكَاتٍ', 'title-ar');
    chalk('The final test', 'title-en');
    board.append(el('p', 'score', `${pct}%`));
    dockSet(btn('‹ Back', home), btn('Reading room', () => readingRoom()), el('span', 'grow'), btn('Take it again', finalTest, true));
    await speak(pct >= 70 ? L.finalPassed : L.retry, me);
  }

  // ── 5 · the reading room: a line without harakat → read aloud → the endings → every haraka → listen ──
  async function readingRoom(tab = 'quran', x = 0) {
    const me = newScene(); setUrl(`do=read${tab === 'hadith' ? '&from=hadith' : ''}`); syllabus();
    const d = await practiceData(); if (me !== scene) return;
    const pool = tab === 'hadith' ? HADITH : (d.drills.ayah ?? []).map((it) => d.ayahs[it[0]]);
    if (!pool.length) { home(); return; }
    x = (x + pool.length) % pool.length;
    showPaper();
    const tabs = el('div', 'chips');
    for (const [id, name] of [['quran', 'Qur’an'], ['hadith', 'Hadith (an-Nawawī’s Forty)']]) {
      const b = el('button', '', name); b.type = 'button'; b.setAttribute('aria-pressed', String(id === tab)); b.addEventListener('click', () => readingRoom(id, 0)); tabs.append(b);
    }
    let line, words, vocWords, cap, listenable = tab === 'quran';
    if (tab === 'hadith') {
      const h = pool[x];
      vocWords = h.ar.split(' '); words = vocWords.map(bare);
      cap = `Hadith ${h.n} of an-Nawawī’s Forty · ${h.src}`;
      line = ['hadith', words, vocWords];
    } else {
      line = pool[x]; words = line[1]; vocWords = line[2];
      cap = `Sūrah ${line[0].replace(':', ', āyah ')}`;
    }
    const capEl = el('div', 'cap'); capEl.append(el('span', '', cap), el('span', '', `${x + 1} of ${pool.length}`));
    let shown = 'bare';
    const holder = el('div');
    const draw = (marks = []) => {
      const p = ayahLine(line, { voc: shown === 'all', endings: shown === 'end' });
      [...p.children].forEach((s, k) => { if (marks[k]) s.classList.add(marks[k]); });
      holder.replaceChildren(p);
    };
    draw();
    const extra = el('div', 'hk-extra');
    paper.append(tabs, capEl, holder, extra);
    const showEnd = btn('Show the endings', async () => { shown = 'end'; draw(); await speak(L.endings, me); });
    const showAll = btn('Show every haraka', async () => {
      shown = 'all'; draw();
      if (tab === 'hadith') {
        const h = pool[x]; const box = el('div', 'hk-notes');
        box.append(el('p', 'en', h.en));
        const ul = el('ul');
        for (const [w, why] of h.notes) { const li = el('li'); const a = el('span', 'ar', w); a.lang = 'ar'; li.append(a, ` · ${why}`); ul.append(li); }
        box.append(ul); extra.replaceChildren(box);
      }
      await speak(L.allShown, me);
    }, true);
    const mark = (good) => { if (good) prog.set((p) => { p.read = (p.read ?? 0) + 1; }); readingRoom(tab, x + 1); };
    dockSet(btn('‹ Back', home),
      btn('🎙 Read aloud', async () => {
        const r = await recite(words, me); if (!r) return;
        draw(r.cls);
      }),
      showEnd, showAll,
      listenable && btn('▶ Listen', () => hear(line[0])),
      listenable && reciterPick(),
      el('span', 'grow'),
      btn('I made mistakes', () => mark(false)),
      btn('I read it right ›', () => mark(true), true));
    if (x === 0) await speak(L.readingRoom, me); else await speak(L.readFirst, me);
  }

  // the student reads aloud; the Sheikh follows the words (the Qāf listening model, or the browser's own recogniser)
  const SR = getSpeechRecognition();
  let rec = null, listening = false, stopTimer = 0, onStop = null, primed = false;
  function stopListening(report = true) {
    if (!listening) return; listening = false; clearTimeout(stopTimer);
    try { rec?.stop(); } catch {}
    sheikh.dataset.state = 'idle';
    const f = onStop; onStop = null; if (report && f) f();
  }
  function listen(words) {
    return new Promise((resolve) => {
      const plain = words.map((w) => normalize(w)).filter(Boolean);
      const marks = [];
      if (!SR) { resolve({ marks, plain, none: true }); return; }
      if (!primed) { primed = true; preloadEngine(); }
      listening = true; sheikh.dataset.state = 'listening';
      let pos = 0;
      rec = tuneRecognition(new SR());
      rec.getExpected = () => plain.slice(pos);
      Object.assign(rec, { lang: 'ar-SA', continuous: true, interimResults: true, maxAlternatives: 3 });
      rec.onresult = (ev) => {
        for (let r = ev.resultIndex; r < ev.results.length; r++) {
          const res = ev.results[r];
          if (res.track) { for (const t of res.track) { marks[pos] = t.kind; pos++; } }
          else if (res.isFinal) {
            for (const said of normalize(res[0].transcript).split(' ')) {
              const k = plain.slice(pos, pos + 3).findIndex((p) => p === said);
              if (k >= 0) { for (let y = 0; y < k; y++) marks[pos + y] = 'missed'; marks[pos + k] = 'read'; pos += k + 1; }
            }
          }
        }
        if (pos >= plain.length) stopListening();
      };
      rec.onerror = () => {};
      rec.onend = () => { if (listening) { try { rec.start(); } catch {} } };
      onStop = () => resolve({ marks, plain });
      try { rec.start(); } catch {}
      stopTimer = setTimeout(() => stopListening(), 60000);
    });
  }
  async function recite(words, me) {
    if (listening) { stopListening(); return null; }
    await speak(L.yourTurn, me); if (me !== scene) return null;
    const keep = [...dock.children]; dockSet(btn('■ Finished', () => stopListening(), true));
    const r = await listen(words);
    dock.replaceChildren(...keep);
    if (me !== scene) return null;
    const cls = r.marks.map((m) => (m === 'read' ? 'ok' : m === 'weak' ? 'weak' : m ? 'bad' : ''));
    const read = r.marks.filter((m) => m === 'read').length;
    const say = r.none ? L.noListening : !r.marks.some(Boolean) ? L.heardNone : read / r.plain.length >= 0.6 ? L.followed : L.readAgain;
    speak(say, me);
    return { cls };
  }

  // ── start: from the link (?topic=…&do=…), or the class ──
  const ti = list.findIndex((t) => t.id === start.topic);
  if (start.do === 'final') finalTest();
  else if (start.do === 'read') readingRoom(start.from === 'hadith' ? 'hadith' : 'quran');
  else if (ti >= 0) (start.do === 'quiz' ? quiz : start.do === 'practise' && list[ti].drill ? practise : teach)(ti);
  else if (start.do === 'learn') syllabusScene();
  else home();
  return { stop: () => newScene() };
}
