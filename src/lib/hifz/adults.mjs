// The Hifz Halqa for adults (/quran/hifz/, the Quran Library): the same Worker routes as the children's (the token is
// the adult's own, 'adult:<user>', the learner 'a:<user>'), the same Sheikh-as-Ustadh rules and the Ustadh's step-in.
// Four tabs, as in the approved mockup: Today (the Ustadh's note at the top, the three parts, this week, the juz exam,
// the watch list) · My map · Exams · Certificates. Each part opens the Learn with the Sheikh room on the page, locked on
// the range (onRecite(launch)); the page posts the result back with postResult. No audio ever leaves the device.
import { hifzCall, localDay } from './api.mjs';
import { PART_INFO, rangeLabel, launchOf, examLaunch, lessonPayload } from './today.mjs';
import { mountJoin, earLine } from './join.mjs';
import { JUZ_NAMES } from './plan.mjs';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const btn = (cls, text, on) => { const b = el('button', cls, text); b.type = 'button'; if (on) b.addEventListener('click', on); return b; };
const TABS = [['today', 'Today'], ['map', 'My map'], ['exams', 'Exams'], ['certs', 'Certificates']];
const STEPS = { sabaq: 'Listen to the Sheikh and repeat after him (Teach me), then recite it from memory.', sabqi: 'Your last lessons, from memory.', manzil: 'Every page you hold comes round in turn.' };

export function mountAdultHifz(root, { token, username = '', name = '', gender = '', surahs = [], onRecite, onPractise = null, homeUrl = '/', certUrl = (c) => `/certificate/#${c}` }) {
  const S = { tab: (location.hash.slice(1) || 'today'), today: null, map: null, msg: '' };
  if (!TABS.some(([k]) => k === S.tab)) S.tab = 'today';
  root.classList.add('hz', 'hz-ad');
  const call = (path, opts = {}) => hifzCall(path, { token, ...opts });
  const label = (r) => rangeLabel(r, surahs);
  // not in a halqa yet: the brief, the request and the pre-assessment (join.mjs), drawn into the page body
  let join = null;
  const joinRoot = el('div', 'hz-ad-joinwrap');
  const joinView = () => join ?? (join = mountJoin(joinRoot, { call, kind: 'adult', bare: true, name, gender: /^f/i.test(gender) ? 'f' : /^m/i.test(gender) ? 'm' : '',
    onRecite, onPractise, onLater: () => location.assign(homeUrl), onMember: () => { if (S.today && !S.today.member) load(); } }));

  async function load() {
    if (!root.childElementCount) root.append(el('p', 'hz-msg', 'Loading your halqa…'));
    const [t, m] = await Promise.all([call(`/me/today?day=${localDay()}`), call('/me/map')]);
    if (!t.ok) { root.replaceChildren(el('p', 'hz-msg err', t.message)); return; }
    S.today = t; S.map = m.ok ? m : null;
    draw();
  }

  function head() {
    const t = S.today, h = el('div', 'hz-ad-head'), w = el('div');
    const ar = el('p', 'hz-ar hz-ad-ar', 'حلقة التحفيظ'); ar.lang = 'ar'; ar.dir = 'rtl';
    w.append(ar, el('h1', null, 'Hifz Halqa'));
    if (t?.member) w.append(el('p', 'hz-muted hz-small', t.halqa.name));
    h.append(w);
    if (t?.member && !t.placement && !t.paused) {
      const nav = el('nav', 'hz-ad-tabs'); nav.setAttribute('aria-label', 'Halqa');
      for (const [k, txt] of TABS) {
        const a = el('a', null, txt); a.href = `#${k}`;
        if (k === S.tab) a.setAttribute('aria-current', 'page');
        a.addEventListener('click', (e) => { e.preventDefault(); S.tab = k; history.replaceState(null, '', `#${k}`); draw(); });
        nav.append(a);
      }
      h.append(nav);
    }
    return h;
  }

  function draw() {
    const t = S.today, body = el('div', 'hz-ad-body');
    if (!t.member) {
      joinView().show(t.enrol ?? null);
      body.append(joinRoot);
    } else if (t.placement) body.append(el('p', 'hz-note', `Your Ustadh will hear you read first. Then your hifz starts here.`));
    else if (t.paused) body.append(el('p', 'hz-note', 'Your hifz is paused for now.'));
    else if (S.tab === 'map') body.append(mapTab());
    else if (S.tab === 'exams') body.append(examsTab());
    else if (S.tab === 'certs') body.append(certsTab());
    else body.append(todayTab());
    if (S.msg) body.prepend(el('p', 'hz-msg ok', S.msg));
    root.replaceChildren(head(), body);
  }

  // ── Today ──
  function todayTab() {
    const t = S.today, sheikh = t.listener === 'sheikh';
    const wrap = el('div', 'hz-ad-grid'), main = el('div', 'hz-ad-main'), side = el('aside', 'hz-ad-side');
    if (t.welcome) {   // "You're in!": once, after the request was approved
      const w = el('section', 'hz-welcome');
      w.append(el('p', 'hz-welcome-h', "You're in!"), el('p', null, `Your class: ${t.welcome.section}.`), el('p', null, t.welcome.startJuz ? `You start at Juz ${t.welcome.startJuz}.` : 'You hold it all: your revision starts now.'),
        btn('hz-btn primary', "Let's begin", async () => { t.welcome = null; draw(); await call('/me/enrol/seen', { method: 'POST', body: {} }); }));
      main.append(w);
    }
    if (t.notes?.length) {
      const n = el('section', 'hz-ad-note'); n.setAttribute('aria-label', 'Note from your Ustadh');
      n.append(el('span', 'hz-av', 'U'));
      const d = el('div'); d.append(el('p', 'b', 'Your Ustadh left you a note'), el('p', null, `“${t.notes[0].text}”`));
      n.append(d); main.append(n);
    }
    const hh = el('div', 'hz-ad-today-h');
    hh.append(el('h2', null, `Today · ${new Date().toLocaleDateString('en-GB', { weekday: 'long' })}`),
      el('p', 'hz-muted hz-small', [t.week ? `Day ${t.week.days} of ${t.week.of} this week` : '', t.juz ? `Juz ${t.juz.juz}` : ''].filter(Boolean).join(' · ')));
    main.append(hh);
    const ul = el('ul', 'hz-ad-parts');
    let accent = false;
    if (t.examGate && !t.dohr) ul.append(note(`New lessons begin again when you pass the Juz ${t.examGate} exam. Your revision goes on as usual.`));
    if (t.dohr || t.planPaused) ul.append(note(t.dohr ? `No new lesson today: revise your old pages well first. ${sheikh ? 'The Sheikh' : 'Your Ustadh'} starts new lessons again after that.` : `Your Ustadh has paused new lessons.`));
    for (const p of t.parts) {
      const info = PART_INFO[p.part], li = el('li');
      li.append(el('span', `n${p.done ? ' ok' : ''}`, p.done ? '✓' : String(info.n)));
      const d = el('div', 'w');
      d.append(el('p', 'k', `${info.title} · ${info.ar === 'سَبَق' ? 'Sabaq' : info.ar === 'سَبْقِي' ? 'Sabqi' : 'Manzil'}`), el('p', 'r', label(p)));
      if (p.done) d.append(el('p', 'ok', p.part === 'sabaq' ? (p.verdict === 'confirmed' ? (sheikh ? 'Done · heard and confirmed by the Sheikh' : 'Done · confirmed') : `Done · waiting for your Ustadh`) : 'Done · heard by the Sheikh'));
      else if (p.verdict === 'repeat') d.append(el('p', 'due', 'Not yet: read it again, then recite once more.'));
      else d.append(el('p', 'hz-muted hz-small', `${p.lines} line${p.lines === 1 ? '' : 's'}${p.halved ? ' (a shorter lesson today)' : ''}. ${STEPS[p.part]}`));
      li.append(d);
      const acts = el('div', 'a');
      if (p.done) acts.append(btn('hz-btn small', 'Again', () => open(p, 'recite')));
      else {
        if (p.part === 'sabaq') acts.append(btn('hz-btn small', 'Teach me', () => open(p, 'learn')));
        acts.append(btn(`hz-btn small ${!accent ? 'accent' : 'primary'}`, 'Recite', () => open(p, 'recite')));
        accent = true;
      }
      li.append(acts);
      ul.append(li);
    }
    if (!t.parts.length && !t.dohr) ul.append(note('Nothing to recite today.'));
    main.append(ul, el('p', 'hz-muted hz-small', sheikh
      ? `The Sheikh hears your new lesson and confirms it at once. Your Ustadh looks over your week and can step in at any time. Your voice is never recorded.`
      : `What the Sheikh hears today stays provisional: your Ustadh confirms it at the 'ard. Your voice is never recorded.`));
    // the side: the juz exam, this juz, the watch list, the listener
    side.append(examCard());
    const ec = el('section', 'hz-card'); ec.append(el('h3', null, 'Your listener'), earLine(t.ear, { call, onChanged: (k) => { t.ear = k; } })); side.append(ec);
    if (t.juz) {
      const s = el('section', 'hz-card');
      s.append(el('h3', null, t.juz.title));
      const pct = t.juz.ayahs ? Math.round((t.juz.confirmed / t.juz.ayahs) * 100) : 0;
      const bar = el('div', 'hz-ad-bar'); bar.setAttribute('role', 'progressbar'); bar.setAttribute('aria-valuenow', String(pct)); bar.setAttribute('aria-valuemin', '0'); bar.setAttribute('aria-valuemax', '100'); bar.setAttribute('aria-label', `${t.juz.title} confirmed`);
      const f = el('i'); f.style.width = `${pct}%`; bar.append(f);
      s.append(bar, el('p', 'hz-muted hz-small', `${t.juz.confirmed} of ${t.juz.ayahs} ayahs confirmed. The juz exam opens when all of it is.`));
      side.append(s);
    }
    if (t.watch?.length) {
      const s = el('section', 'hz-card'); s.append(el('h3', null, 'Watch list'));
      const wl = el('ul', 'hz-ad-watch');
      for (const x of t.watch) wl.append(el('li', null, `${x.kind === 'weak' ? 'Weak' : x.kind === 'mutashabih' ? 'Similar passages' : 'Tajweed'}: ${String(x.ref).replace(/^p:/, 'page ')}`));
      s.append(wl); side.append(s);
    }
    wrap.append(main, side);
    return wrap;
  }
  const note = (text) => { const li = el('li', 'note'); li.append(el('p', 'hz-muted', text)); return li; };
  function examCard() {
    const ex = S.today.exam, s = el('section', 'hz-card hz-ad-exam');
    if (!ex) { s.append(el('h3', null, 'Juz exam'), el('p', 'hz-muted hz-small', S.today.listener === 'sheikh' ? 'When a whole juz is confirmed, you take its exam with the Sheikh here: three questions, from memory.' : 'Your Ustadh holds your juz exams with you.')); return s; }
    s.append(el('h3', null, `${ex.title} exam`));
    if (ex.state === 'ready') s.append(el('p', 'hz-small', `You hold all of Juz ${ex.juz}. Three questions, each about half a page, from memory. The Sheikh listens.`), btn('hz-btn primary', 'Start the exam', () => exam(ex)));
    else if (ex.state === 'open' && ex.q) s.append(el('p', 'hz-small', `Question ${ex.q.q} of ${ex.of}: begin from ${surahs[ex.q.s1 - 1]?.en ?? `Surah ${ex.q.s1}`}, ayah ${ex.q.a1}, and carry on from memory.`), btn('hz-btn primary', `Recite question ${ex.q.q}`, () => exam(ex)));
    else if (ex.state === 'passed') { s.classList.add('done'); s.append(el('p', 'hz-pass', 'Passed with the Sheikh. Your certificate comes when your Ustadh signs it.')); }
    else if (ex.state === 'notyet') s.append(el('p', 'hz-small', `Not yet. Revise the pages on your watch list. You can take the exam again in ${ex.wait} day${ex.wait === 1 ? '' : 's'}.`));
    else if (ex.state === 'booked') s.append(el('p', 'hz-small', 'Your Ustadh will hold this exam with you.'));
    return s;
  }

  // ── My map ──
  function mapTab() {
    const m = S.map, s = el('section', 'hz-card');
    s.append(el('h2', null, 'My map'), el('p', 'hz-muted hz-small', 'Every juz: what you hold, and what is confirmed (by the Sheikh, or by your Ustadh).'));
    const ul = el('ul', 'hz-ad-map');
    for (const j of m?.juz ?? []) {
      if (!j.memorised && ![30, 29, 28, 1].includes(j.juz)) continue;
      const li = el('li');
      li.append(el('span', 'j', `Juz ${j.juz}`), el('span', 'nm', JUZ_NAMES[j.juz - 1]));
      const bar = el('div', 'hz-ad-bar two'); bar.setAttribute('role', 'img'); bar.setAttribute('aria-label', `Juz ${j.juz}: ${j.memorised} of ${j.ayahs} ayahs held, ${j.confirmed} confirmed`);
      const a = el('i', 'held'); a.style.width = `${(j.memorised / j.ayahs) * 100}%`;
      const b = el('i'); b.style.width = `${(j.confirmed / j.ayahs) * 100}%`;
      bar.append(a, b);
      li.append(bar, el('span', 'n', `${Math.round((j.confirmed / j.ayahs) * 100)}%`));
      ul.append(li);
    }
    s.append(ul);
    const lg = el('p', 'hz-ad-legend'); lg.append(el('span', 'c', 'Confirmed'), el('span', 'h', 'Held, waiting')); s.append(lg);
    return s;
  }
  // ── Exams ──
  function examsTab() {
    const w = el('div', 'hz-ad-cols');
    w.append(examCard());
    const s = el('section', 'hz-card'); s.append(el('h3', null, 'Your exams'));
    const ul = el('ul', 'hz-list');
    for (const e of S.map?.exams ?? []) ul.append(el('li', null, `${e.scope} · attempt ${e.attempt}${e.mode === 'sheikh' ? ' · with the Sheikh' : ''} · ${e.status === 'graded' ? `${e.total} ${e.band}` : 'in progress'} · ${e.date}`));
    if (!ul.childElementCount) ul.append(el('li', 'hz-muted', 'No exams yet.'));
    s.append(ul); w.append(s);
    return w;
  }
  // ── Certificates ──
  function certsTab() {
    const s = el('section', 'hz-card'); s.append(el('h2', null, 'Certificates'), el('p', 'hz-muted hz-small', 'Each one is signed by your Ustadh or examiner, and anyone can check it with its code.'));
    const ul = el('ul', 'hz-list');
    for (const c of S.map?.certificates ?? []) { const li = el('li'); li.append(el('span', null, `${c.title.replace("Ta'aleem Hifz Assessment Certificate: ", '')} · ${c.band} · ${c.date}${c.revoked ? ' · revoked' : ''}`), Object.assign(el('a', 'hz-btn small', 'Open'), { href: certUrl(c.code), target: '_blank' })); ul.append(li); }
    if (!ul.childElementCount) ul.append(el('li', 'hz-muted', S.today.exam?.state === 'passed' ? 'Your passed exam waits for your Ustadh\'s signature.' : 'No certificates yet.'));
    s.append(ul);
    return s;
  }

  // ── reciting: the room on the page, then the result back to the halqa ──
  function open(p, step) {
    const l = launchOf(p.part, step, { young: false, ear: S.today?.ear });
    onRecite({ ...l, part: p.part, step, range: { s1: p.s1, a1: p.a1, s2: p.s2, a2: p.a2 } });
  }
  async function exam(ex) {
    let e = ex;
    if (ex.state === 'ready') { const r = await call('/me/exam/start', { method: 'POST', body: { juz: ex.juz } }); if (!r.ok) { alert(r.message); return; } e = r.exam; }
    if (e?.state !== 'open' || !e.q) return;
    onRecite({ ...examLaunch(S.today?.ear), part: 'exam', exam: { id: e.id, q: e.q.q }, range: { s1: e.q.s1, a1: e.q.a1, s2: e.q.s2, a2: e.q.a2 } });
  }
  // the room's result (halaqah.mjs onDone) → the message shown under it
  async function postResult(launch, res, sessionRef = '') {
    if (launch.part === 'enrol') return joinView().postResult(launch, res);   // the pre-assessment
    if (!launch.counts) return 'Well done. Now recite it from memory: press Done, then Recite.';
    const body = lessonPayload({ part: launch.part === 'exam' ? 'sabaq' : launch.part, range: launch.range, res, sessionRef, day: S.today?.day ?? localDay(), listener: launch.listener === 'none' ? 'base' : launch.listener ?? 'sheikh' });
    if (launch.exam) {
      const x = await call('/me/exam/answer', { method: 'POST', body: { id: launch.exam.id, q: launch.exam.q, tally: body.tally, ayahs: Number(res.ayahCount) || 0 } });
      if (!x.ok) return x.message;
      return !x.done ? `Question ${launch.exam.q} done. Press Done, then recite question ${x.next.q}.` : x.passed ? 'Passed with the Sheikh. Your certificate comes when your Ustadh signs it.' : 'Not yet. Revise the pages on your watch list, and take the exam again soon.';
    }
    const r = await call('/me/lesson', { method: 'POST', body });
    if (!r.ok) return r.message;
    if (r.verdict === 'pass') return launch.part === 'sabaq' ? (r.heardBy === 'sheikh' ? 'The Sheikh heard it. Well done.' : `Well done. Your Ustadh will hear it at the 'ard.`) : 'Well revised.';
    return 'Not yet. Read it again from the mushaf, then recite once more.';
  }

  load();
  return { refresh: load, postResult };
}
