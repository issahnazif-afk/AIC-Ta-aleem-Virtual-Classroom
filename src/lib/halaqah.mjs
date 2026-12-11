// "Learn Qur'an with the Sheikh": reading from the mushaf to the Sheikh, in the way the reader chooses.
// One room, used in the classroom (Levels 1 to 4) and in the adults' Quran Library:
//
//   free     Free reading, as in Recite: the Sheikh follows every word and helps when the reader stops
//   correct  Sheikh corrects: as in a halaqah, he stops the reader at each mistake, lets them try again,
//            then says the word for them to say after him
//   teach    Teach me: the Sheikh recites each ayah and the reader repeats it after him, corrected as above;
//            then they read the whole page to him, and he teaches again what still needs it (or, with "read
//            the page first", he teaches only when that first reading has 4 or more mistakes)
//
// The listening itself is the classroom engine (engine.mjs, listen: free | correct | teach).
//   mountHalaqah(root, { audience, level, gender, reciters, defaultReciter, localAsr, onDone(result), onExit })
//   audience: 'kids' | 'adult'; level: the class Level 1–4 (kids). onDone gets the finished session, to log it.
//   Launch parameters (all optional): range { s1, a1, s2, a2 } or { page, pages }; listen (a LISTEN key); check (a
//   LEVELS key). With locked: true the room opens straight on that range with those settings, the setup screen is
//   skipped, "Read again" repeats the same range, and onDone always gets the result (with locked and range on it).
//   byHeart (with locked): the words are hidden and appear as they are recited (from memory).
//   listener (optional): the listener to use ('sheikh-h' | 'sheikh' | 'base' | 'none'; the Hifz Halqa member's own
//   choice); without it, 'Sheikh corrects' uses the Sheikh listener and the others the gentle one.
//   opening (with locked): the Hifz-test style. The Sheikh recites the opening words of the range and the reader
//   carries on to its end from memory (the pre-assessment's memory check). "Hear this ayah" and hints are hidden.
import { getJson, store } from './client.mjs';
import { createEngine, TEACH_AT } from './engine.mjs';
import { getSpeechRecognition } from './speech.mjs';
import { LEVELS, mistakesTotal } from './session.mjs';
import { phrase, praiseFor, stopVoice } from './phrases.mjs';
import { renderSpots } from './spots.mjs';
import { sheikhAvatar } from './sheikh-avatar.mjs';

export const LISTEN = {
  free: { name: 'Free reading', ar: 'قِرَاءَةٌ حُرَّة', text: 'Read on your own. The Sheikh follows every word and helps only when you stop.' },
  correct: { name: 'Sheikh corrects', ar: 'ٱلشَّيْخُ يُصَحِّح', text: 'As in the halaqah: at a mistake the Sheikh stops you, lets you try again, then says the word for you to say after him.' },
  teach: { name: 'Teach me', ar: 'عَلِّمْنِي', text: 'The Sheikh recites each ayah and you repeat it after him, as he listens and corrects you. Then you read him the whole page, until it is right.' },
};
const KEY = 'hq-last';
const TAGS = { idle: 'Sheikh', speaking: 'Reciting', listening: 'Listening', prompt: 'Giving the word', stop: 'Stop' };
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const btn = (cls, text) => { const b = el('button', cls, text); b.type = 'button'; return b; };
const sex = (g) => (/^f/i.test(String(g || '')) ? 'f' : /^m/i.test(String(g || '')) ? 'm' : '');

export function mountHalaqah(root, opts = {}) {
  const { audience = 'kids', level = 1, reciters = [], defaultReciter = reciters[0]?.id, localAsr = false, onDone, onExit } = opts;
  const locked = !!(opts.locked && opts.range);
  const byHeart = locked && !!opts.byHeart;   // a locked launch can hide the text: recited from memory (Hifz Halqa)
  const opening = locked && !!opts.opening;
  const EARS = ['sheikh-h', 'sheikh', 'base', 'none'];
  const earFor = (listen) => (EARS.includes(opts.listener) ? opts.listener : listen === 'correct' ? 'sheikh' : 'base');
  const gender = sex(opts.gender);
  const kids = audience === 'kids';
  const young = kids && level <= 2;
  let meta = null, engine = null, started = 0, timer = 0;
  const last = { listen: 'correct', readFirst: false, page: 1, pages: 1, reciter: defaultReciter, check: kids ? (young ? 'beginner' : 'intermediate') : 'advanced', ...store.get(KEY, {}) };
  if (opts.listen && LISTEN[opts.listen]) last.listen = opts.listen;
  if (opts.check && LEVELS[opts.check]) last.check = opts.check;
  let lockedRange = null;
  root.classList.add('hq');
  root.replaceChildren();

  // ── 1 · choose ──
  const setup = el('section', 'hq-setup');
  const head = el('div', 'hq-head');
  head.append(el('p', 'hq-kicker', kids ? `Level ${level} · Qur'an` : 'Quran Library'), el('h1', 'hq-h', "Learn Qur'an with the Sheikh"));
  const arT = el('p', 'hq-ar', 'تَعَلَّمِ ٱلْقُرْآنَ مَعَ ٱلشَّيْخ'); arT.lang = 'ar'; arT.dir = 'rtl'; head.append(arT);
  head.append(el('p', 'hq-lede', 'Read from the mushaf to the Sheikh. First choose how he should listen.'));
  const modes = el('div', 'hq-modes'); modes.setAttribute('role', 'radiogroup'); modes.setAttribute('aria-label', 'How the Sheikh listens');
  Object.entries(LISTEN).forEach(([id, m], i) => {
    const b = btn('hq-mode'); b.setAttribute('role', 'radio'); b.dataset.listen = id;
    const n = el('span', 'hq-mode-n', String(i + 1));
    const a = el('span', 'hq-mode-ar', m.ar); a.lang = 'ar'; a.dir = 'rtl';
    b.append(n, el('b', null, m.name), a, el('span', 'hq-mode-t', m.text));
    b.addEventListener('click', () => pick(id));
    modes.append(b);
  });
  const firstBox = el('label', 'hq-first');
  const firstIn = Object.assign(el('input'), { type: 'checkbox', checked: !!last.readFirst });
  firstBox.append(firstIn, el('span', null, `Teach me: let me read the page first. The Sheikh teaches it only if I make ${TEACH_AT} or more mistakes.`));
  firstIn.addEventListener('change', () => { last.readFirst = firstIn.checked; });
  const pick = (id) => { last.listen = id; firstBox.hidden = id !== 'teach'; modes.querySelectorAll('.hq-mode').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.listen === id))); };
  const fields = el('div', 'hq-fields');
  const fld = (label, input) => { const l = el('label', 'hq-fld'); l.append(el('span', null, label), input); fields.append(l); return input; };
  const surahSel = fld('Surah', el('select'));
  const pageIn = fld('Mushaf page', Object.assign(el('input'), { type: 'number', min: 1, max: 604, value: last.page }));
  const pagesSel = fld('How many pages', el('select'));
  [1, 2, 3, 5].forEach((n) => pagesSel.append(new Option(n === 1 ? '1 page' : `${n} pages`, n)));
  pagesSel.value = String(last.pages);
  const voiceSel = fld("The Sheikh's recitation", el('select'));
  reciters.forEach((r) => voiceSel.append(new Option(r.name, r.id)));
  if (last.reciter && reciters.some((r) => r.id === last.reciter)) voiceSel.value = last.reciter;
  const checkSel = fld('How strict', el('select'));
  ['beginner', 'intermediate', 'advanced', 'ijazah'].forEach((k) => checkSel.append(new Option(LEVELS[k].name, k)));
  checkSel.value = last.check;
  const where = el('p', 'hq-where');
  const err = el('p', 'hq-err'); err.setAttribute('role', 'alert');
  const go = btn('hq-go', 'Begin, bismillah'), back = btn('hq-back', 'Back');
  const row = el('div', 'hq-row'); row.append(go, back);
  setup.append(head, el('h2', 'hq-h2', 'How should the Sheikh listen?'), modes, firstBox, el('h2', 'hq-h2', 'What will you read?'), fields, where, err, row);

  // the surah's first page, and the ayahs of a run of pages
  const pageOf = (s) => { let p = 1; meta.pages.forEach((x, i) => { if (x.s < s || (x.s === s && x.a <= 1)) p = i + 1; }); return p; };
  const before = (s, a) => (a > 1 ? { s, a: a - 1 } : s > 1 ? { s: s - 1, a: meta.surahs[s - 2].ayahs } : { s: 1, a: 1 });
  // the surah the reader chose: reading starts at its first ayah, not at the top of a page it shares with the surah
  // before it (cleared when the page number is typed by hand)
  const startOn = (p) => (last.start && pageOf(last.start.s) === p ? last.start : null);
  function rangeOf(p, n) {
    const a = startOn(p) ?? meta.pages[p - 1];
    const next = meta.pages[p - 1 + n];
    const b = next ? before(next.s, next.a) : { s: 114, a: 6 };
    return { s1: a.s, a1: a.a, s2: b.s, a2: b.a };
  }
  const nameOf = (s) => meta.surahs[s - 1]?.en ?? `Surah ${s}`;
  function describe() {
    const p = Math.min(604, Math.max(1, Number(pageIn.value) || 1)), n = Number(pagesSel.value);
    const r = rangeOf(p, Math.min(n, 605 - p));
    where.textContent = `Page ${p}${n > 1 ? `–${Math.min(604, p + n - 1)}` : ''}: ${nameOf(r.s1)} ${r.s1}:${r.a1} to ${r.s1 === r.s2 ? '' : nameOf(r.s2) + ' '}${r.s2}:${r.a2}`;
    if (Number(surahSel.value) !== r.s1) surahSel.value = String(r.s1);
  }
  surahSel.addEventListener('change', () => {
    const s = Number(surahSel.value);
    last.start = { s, a: 1 };
    pageIn.value = String(pageOf(s));
    describe();
  });
  pageIn.addEventListener('input', () => { last.start = null; describe(); });
  pagesSel.addEventListener('change', describe);
  back.addEventListener('click', () => onExit?.());
  pick(last.listen);
  getJson('meta.json').then((m) => {
    meta = m;
    meta.surahs.forEach((s) => surahSel.append(new Option(`${s.n}. ${s.en}`, s.n)));
    describe();
  }).catch(() => { err.textContent = 'The mushaf could not be loaded. Check the connection and try again.'; });

  // ── 2 · the room ──
  const room = el('section', 'hq-room'); room.hidden = true;
  const bar = el('div', 'hq-bar');
  const title = el('b', 'hq-title'), step = el('span', 'hq-step'), clock = el('span', 'hq-clock', '00:00');
  const size = el('div', 'hq-size'); size.setAttribute('role', 'radiogroup'); size.setAttribute('aria-label', 'Text size');
  // Focus: one ayah at a time, large (Levels 1–2 start here); Page: Madani Classic, the whole page; A+ and A++ larger flowing text
  let textSize = store.get('hq-size', young ? 'focus' : 'page');
  [['focus', 'Focus'], ['page', 'Page'], ['large', 'A+'], ['xl', 'A++']].forEach(([id, t]) => {
    const b = btn('hq-size-b', t); b.setAttribute('role', 'radio'); b.dataset.size = id; b.setAttribute('aria-checked', String(id === textSize));
    b.addEventListener('click', () => { textSize = id; store.set('hq-size', id); size.querySelectorAll('button').forEach((x) => x.setAttribute('aria-checked', String(x.dataset.size === id))); engine?.relayout(); });
    size.append(b);
  });
  // tajweed colours drawn by the mushaf font (src/lib/qpc.mjs)
  let tajweedOn = store.get('hq-tajweed', false);
  const tjBtn = btn('hq-size-b hq-tj', 'Tajweed'); tjBtn.setAttribute('aria-pressed', String(tajweedOn)); tjBtn.title = 'Tajweed colours';
  tjBtn.addEventListener('click', () => { tajweedOn = !tajweedOn; store.set('hq-tajweed', tajweedOn); tjBtn.setAttribute('aria-pressed', String(tajweedOn)); engine?.relayout(); });
  const end = btn('hq-end', 'End');
  bar.append(title, step, size, tjBtn, clock, end);
  const side = el('aside', 'hq-side');
  const sheikhBox = el('div', 'hq-sheikh'); sheikhBox.dataset.state = 'idle';
  const avatar = sheikhAvatar();
  const tag = el('span', 'hq-s-tag', 'Sheikh');
  const face = el('div', 'hq-face'); face.append(avatar, tag);
  const sAr = el('p', 'hq-s-ar'); sAr.lang = 'ar'; sAr.dir = 'rtl';
  const sEn = el('p', 'hq-s-en');
  const bubble = el('div', 'hq-bubble'); bubble.setAttribute('aria-live', 'polite'); bubble.append(sAr, sEn);
  sheikhBox.append(face, bubble);
  const statusP = el('p', 'hq-status'); statusP.setAttribute('aria-live', 'polite');
  const whereP = el('p', 'hq-at');
  const tools = el('div', 'hq-tools');
  const mic = btn('hq-mic', 'Microphone'), hear = btn('hq-tool', '🔊 Hear this ayah'), hint = btn('hq-tool', 'Show the next word');
  tools.append(mic, hear, hint);
  const legend = el('p', 'hq-legend');
  legend.innerHTML = '<span class="g">■ read</span> <span class="r">■ mistake</span> <span class="a">■ shown or given</span>';
  side.append(sheikhBox, statusP, whereP, tools, legend);
  const stage = el('div', 'stage hq-stage');
  const main = el('div', 'hq-main'); main.append(side, stage);
  room.append(bar, main);

  // ── 3 · the report ──
  const report = el('section', 'hq-report'); report.hidden = true;

  root.append(setup, room, report);

  const ui = {
    sheikh(state, ar, en) { sheikhBox.dataset.state = state; avatar.dataset.state = state; tag.textContent = TAGS[state] ?? 'Sheikh'; sAr.textContent = ar ?? ''; sEn.textContent = en ?? ''; },
    status(text, kind = '') { statusP.textContent = text; statusP.dataset.kind = kind; },
    where(w) { whereP.textContent = w?.label ?? ''; },
    mic(on) { mic.setAttribute('aria-pressed', String(!!on)); mic.textContent = on ? '● Listening' : 'Microphone paused'; },
    progress(p) {
      const st = p.step;
      if (!st) { step.textContent = ''; return; }
      step.textContent = st.kind === 'ayah' ? `Page ${st.page} · learning ${st.label}${st.tries > 1 ? ` · try ${st.tries}` : ''}`
        : st.round > 0 ? `Page ${st.page} · reading it again (round ${st.round})` : `Page ${st.page} · first reading`;
      room.dataset.step = st.kind;
    },
    textSize: () => textSize,
    script: () => (tajweedOn ? 'tajweed' : 'plain'),
    finished: (res) => done(res),
  };

  go.addEventListener('click', async () => {
    err.textContent = '';
    if (!meta) return;
    const p = Math.min(604, Math.max(1, Number(pageIn.value) || 1)), n = Math.min(Number(pagesSel.value), 605 - p);
    Object.assign(last, { page: p, pages: n, reciter: voiceSel.value, check: checkSel.value });
    store.set(KEY, last);
    await begin(rangeOf(p, n));
  });
  async function begin(range) {
    const { SR } = getSpeechRecognition({ localAsr, track: true });
    if (!SR) { err.textContent = 'Listening needs Chrome or Edge on a computer, with a microphone.'; if (locked) { setup.hidden = false; row.hidden = false; } return; }
    setup.hidden = true; report.hidden = true; room.hidden = false;
    room.dataset.listen = last.listen;
    title.textContent = opening ? 'From memory' : LISTEN[last.listen].name;
    hint.hidden = opening || !LEVELS[last.check].hints;
    hear.hidden = opening;
    // 'Sheikh corrects' listens with the Qāf Sheikh listener (word by word in order: a skipped ayah is not passed over)
    engine = createEngine({ stage, SR, level: last.check, reciter: last.reciter, gender, ui, young, listen: last.listen, readFirst: !!last.readFirst, listener: earFor(last.listen) });
    started = Date.now();
    clearInterval(timer);
    timer = setInterval(() => { const s = Math.floor((Date.now() - started) / 1000); clock.textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }, 1000);
    try { if (opening) await engine.startHifz(range, { fixed: true }); else await engine.startReading(range, byHeart); }
    catch (e) { room.hidden = true; setup.hidden = false; err.textContent = e.message || 'Could not start.'; }
    room.scrollIntoView({ block: 'start' });
  }
  mic.addEventListener('click', () => engine?.toggleMic());
  hear.addEventListener('click', () => engine?.listen());
  hint.addEventListener('click', () => engine?.hint());
  end.addEventListener('click', () => engine?.end());

  async function done(res) {
    clearInterval(timer);
    stopVoice();
    const t = res.tally;
    const pct = t.words ? Math.round((t.first / t.words) * 100) : 0;
    const total = mistakesTotal(t, last.check);
    report.replaceChildren();
    const pr = phrase(t.words ? praiseFor(t.words ? t.first / t.words : 0, t.prompt, t.hint) : 'ahsant', gender);
    const prEl = el('p', 'hq-praise', t.words ? pr.ar : ''); prEl.lang = 'ar'; prEl.dir = 'rtl';
    report.append(el('p', 'hq-kicker', LISTEN[res.listen ?? last.listen].name), el('h2', 'hq-h', t.words ? 'Session complete' : 'No recitation was heard'), prEl);
    const stats = el('div', 'hq-stats');
    for (const [k, v] of [['Ayahs read', res.ayahCount], ['Words', t.words], ['Right first time', `${pct}%`], ['Mistakes', total], ['Minutes', Math.max(1, Math.round(res.ms / 60000))]]) {
      const d = el('div', 'hq-stat'); d.append(el('b', null, String(v)), el('span', null, k)); stats.append(d);
    }
    report.append(stats);
    if (res.pages?.length) {
      const ul = el('ul', 'hq-pages');
      for (const pg of res.pages) {
        const li = el('li', pg.passed ? 'ok' : 'again');
        const mk = (n) => `${n} mistake${n === 1 ? '' : 's'}`;
        li.append(el('b', null, `Page ${pg.page}`), el('span', null,
          !pg.rounds ? `Read well the first time (${mk(pg.first)})`
            : pg.passed ? `Taught ayah by ayah${pg.rounds > 1 ? ` (${pg.rounds} rounds)` : ''}, then read well (${mk(pg.last)})`
              : `Taught ${pg.rounds} rounds; still ${mk(pg.last)}: go over it again next time`));
        ul.append(li);
      }
      report.append(el('h3', 'hq-h3', 'The pages'), ul);
    }
    if (res.spots?.length) {
      const sp = el('div', 'hq-spots spots');
      report.append(el('h3', 'hq-h3', 'Words to practise'), el('p', 'hq-note', 'Tap a word to hear it from the reciter, then say it after him.'), sp);
      renderSpots(sp, res.spots);
    }
    const sent = el('p', 'hq-note');
    const again = btn('hq-go', 'Read again'), fin = btn('hq-back', 'Done');
    const r2 = el('div', 'hq-row'); r2.append(again, fin);
    report.append(sent, r2);
    again.addEventListener('click', () => {
      report.hidden = true;
      if (locked && lockedRange) { begin(lockedRange); return; }
      setup.hidden = false; root.scrollIntoView({ block: 'start' });
    });
    fin.addEventListener('click', () => onExit?.());
    room.hidden = true; report.hidden = false;
    root.scrollIntoView({ block: 'start' });
    engine = null;
    if (onDone && (t.words || locked)) {
      sent.textContent = kids ? 'Sending to your teacher…' : 'Saving to your account…';
      const extra = locked ? { locked: true, range: lockedRange } : {};
      try { const m = await onDone({ ...res, listen: res.listen ?? last.listen, check: last.check, pct, mistakes: total, minutes: Math.max(1, Math.round(res.ms / 60000)), ...extra }); sent.textContent = m || ''; }
      catch { sent.textContent = ''; }
    }
  }

  // locked launch: straight into the room on the given range (a page range waits for the mushaf index)
  if (locked) {
    setup.hidden = true;
    const r = opts.range;
    const open = (rg) => { lockedRange = rg; begin(rg); };
    if (r.page) {
      getJson('meta.json').then((m) => {
        meta = meta || m;
        const p = Math.min(604, Math.max(1, Number(r.page) || 1));
        open(rangeOf(p, Math.min(Math.max(1, Number(r.pages) || 1), 605 - p)));
      }).catch(() => { setup.hidden = false; err.textContent = 'The mushaf could not be loaded. Check the connection and try again.'; });
    } else {
      open({ s1: Number(r.s1), a1: Number(r.a1), s2: Number(r.s2 ?? r.s1), a2: Number(r.a2) });
    }
  }

  return {
    stop() { clearInterval(timer); try { engine?.pause(); } catch {} stopVoice(); engine = null; },
    get running() { return !!engine; },
  };
}
