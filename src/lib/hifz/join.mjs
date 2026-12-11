// Joining the Hifz Halqa (phase 1c), the student's side: the short brief, "I'd like to join", the join form, the
// automated pre-assessment (a reading check, then the memory check) and the thank-you. One module for the children's
// home (src/pages/index.astro: the Hifz Halqa tile) and the adults' Quran Library (/quran/hifz/, adults.mjs).
// The Worker decides everything (GET/POST /api/hifz/me/enrol…); this only shows it. Students are never told which
// member of staff approves them: "Ta'aleem's Sheikhs will look at your request and place you in a class."
//   mountJoin(root, { call, kind: 'child' | 'adult', young, first, level, gender, parent, name, onRecite(launch),
//                     onPractise(), onMember() })  → { show(request), postResult(launch, res) }
// Each recitation opens the Learn with the Sheikh room (halaqah.mjs) through onRecite, locked on the passage the
// Worker drew: the reading check with the text visible and the gentle listener, the memory check in the Hifz-test
// style (opening: the Sheikh recites the opening words). Only the tally's numbers go back. No audio leaves the device.
import { EARS, EAR_INFO, DEFAULT_EAR, DIRECTIONS, DIRECTION_INFO } from './enrol.mjs';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const btn = (cls, text, on) => { const b = el('button', cls, text); b.type = 'button'; if (on) b.addEventListener('click', on); return b; };
const TALLY = ['words', 'first', 'wrong', 'prompt', 'hint', 'unclear', 'back', 'tajweed'];
const numbers = (t = {}) => Object.fromEntries(TALLY.map((k) => [k, Math.max(0, Math.round(Number(t[k]) || 0))]));
export const SHEIKHS_LINE = "Ta'aleem's Sheikhs will look at your request and place you in a class.";

// the short brief: 3–5 plain sentences (children: simpler, fewer words)
export function briefLines(kind, young) {
  if (kind === 'adult') return [
    'The Hifz Halqa is a daily memorisation circle with the Sheikh: each study day a new lesson (sabaq), recent revision (sabqi) and old revision (manzil).',
    'Your week is checked, and each juz ends with an exam. A pass earns a Ta\'aleem certificate that anyone can verify.',
    'The Sheikh hears you on your own device: no audio is recorded or sent anywhere.',
    `After a short check of your reading and what you already hold, ${SHEIKHS_LINE}`,
  ];
  if (young) return [
    'Learn the Qur\'an by heart, a little every day.',
    'Each day: a new lesson, then your recent and old ones, with the Sheikh.',
    'Finish a juz, pass its exam, and get a certificate.',
    'Your voice is never recorded.',
  ];
  return [
    'In the Hifz Halqa you learn the Qur\'an by heart, a little every day, with the Sheikh listening.',
    'Each day has three parts: a new lesson, recent revision and old revision.',
    'Every week your work is checked. Finish a juz, pass its exam, and earn a certificate.',
    'Your voice is never recorded or sent anywhere.',
  ];
}

// the four listeners as big choices (also used on the member's own screens to change it)
export function earChoices(current, onPick, { kid = false } = {}) {
  const g = el('div', 'hz-ears'); g.setAttribute('role', 'radiogroup'); g.setAttribute('aria-label', 'Which listener');
  for (const k of EARS) {
    const b = btn('hz-ear'); b.setAttribute('role', 'radio'); b.dataset.ear = k; b.setAttribute('aria-checked', String(k === current));
    b.append(el('b', null, EAR_INFO[k].name), el('span', null, kid ? EAR_INFO[k].kid : EAR_INFO[k].line));
    b.addEventListener('click', () => { g.querySelectorAll('.hz-ear').forEach((x) => x.setAttribute('aria-checked', String(x === b))); onPick(k); });
    g.append(b);
  }
  return g;
}
// "Listener: Sheikh listener · Change" on a member's Today
export function earLine(current, { call, kid = false, onChanged = () => {} }) {
  const w = el('div', 'hz-earline');
  const t = el('p', 'hz-small'); t.append(document.createTextNode(kid ? 'Your listener: ' : 'Your listener for each day: '), el('b', null, EAR_INFO[current]?.name ?? EAR_INFO[DEFAULT_EAR].name));
  const ch = btn('hz-btn link', 'Change');
  t.append(document.createTextNode(' '), ch);
  w.append(t);
  ch.addEventListener('click', () => {
    ch.hidden = true;
    const msg = el('p', 'hz-msg'); msg.setAttribute('role', 'status');
    w.append(earChoices(current, async (k) => {
      msg.textContent = 'Saving…';
      const r = await call('/me/ear', { method: 'POST', body: { ear: k } });
      msg.className = r.ok ? 'hz-msg ok' : 'hz-msg err';
      msg.textContent = r.ok ? `${EAR_INFO[k].name} it is. Juz exams always use the Sheikh listener.` : r.message;
      if (r.ok) onChanged(k);
    }, { kid }), msg);
  });
  return w;
}

export function mountJoin(root, opts) {
  const { call, kind = 'child', young = false, onRecite, onPractise = null } = opts;
  const kid = kind === 'child';
  const S = { req: null, screen: 'brief', msg: '', busy: false };
  root.classList.add('hz');

  function head(title = 'Hifz Halqa') {
    if (opts.bare) return title === 'Hifz Halqa' ? document.createDocumentFragment() : el('h2', 'hz-join-t', title);   // the page has its own heading
    const h = el('div', 'hz-join-h');
    const ar = el('p', 'hz-ar hz-join-ar', 'حَلْقَةُ ٱلتَّحْفِيظ'); ar.lang = 'ar'; ar.dir = 'rtl';
    h.append(ar, el('h2', null, title));
    return h;
  }
  const wrap = () => el('section', `hz-join${kid ? ' kid' : ''}${young ? ' young' : ''}`);

  function brief() {
    const w = wrap();
    w.append(head());
    const r = S.req;
    if (r?.status === 'declined') {
      const n = el('p', 'hz-note');
      n.append(el('b', null, 'Your last request was not accepted this time. '), document.createTextNode(r.reason || 'You can ask again.'));
      w.append(n);
    }
    const ul = el('ul', 'hz-join-brief');
    for (const t of briefLines(kind, young)) ul.append(el('li', null, t));
    w.append(ul);
    if (kind !== 'adult') w.append(el('p', 'hz-join-who', SHEIKHS_LINE));
    w.append(btn('hz-btn accent big', "I'd like to join", () => { S.screen = 'form'; draw(); }));
    return w;
  }

  function form() {
    const w = wrap();
    w.append(head(kid ? 'Join the Hifz Halqa' : 'Ask to join'));
    const f = { days: 5, listener: DEFAULT_EAR, claim: 'none', juz: 1, direction: 'unsure', gender: opts.gender || '' };
    const q = (text, sub) => { const d = el('div', 'hz-join-q'); d.append(el('h3', null, text)); if (sub) d.append(el('p', 'hz-muted hz-small', sub)); w.append(d); return d; };
    // days a week
    const dq = q(kid ? 'How many days a week?' : 'How many days a week will you study?');
    const days = el('div', 'hz-pills'); days.setAttribute('role', 'radiogroup'); days.setAttribute('aria-label', 'Days a week');
    for (const n of [3, 4, 5, 6, 7]) {
      const b = btn('hz-pill', String(n)); b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(n === f.days));
      b.addEventListener('click', () => { f.days = n; days.querySelectorAll('.hz-pill').forEach((x) => x.setAttribute('aria-checked', String(x === b))); });
      days.append(b);
    }
    dq.append(days);
    // the listener
    const lq = q(kid ? 'Which listener do you want?' : 'Which listener do you want for your daily lessons?', kid ? null : 'You can change it later. Juz exams always use the Sheikh listener.');
    lq.append(earChoices(f.listener, (k) => { f.listener = k; }, { kid }));
    // what they hold
    const cq = q(kid ? 'What do you know by heart already?' : 'What do you hold already?');
    const cl = el('div', 'hz-claims'); cl.setAttribute('role', 'radiogroup'); cl.setAttribute('aria-label', 'What you hold');
    const juzSel = el('select', 'hz-in hz-juzsel'); juzSel.setAttribute('aria-label', 'About how many juz');
    for (let n = 1; n <= 30; n++) juzSel.append(new Option(`${n}`, String(n)));
    juzSel.addEventListener('change', () => { f.juz = Number(juzSel.value); });
    const pickC = (k) => { f.claim = k; cl.querySelectorAll('.hz-claim').forEach((x) => x.setAttribute('aria-checked', String(x.dataset.k === k))); juzSel.disabled = k !== 'juz'; };
    for (const [k, t] of [['none', 'Nothing yet'], ['some', 'Some short surahs'], ['juz', 'About']]) {
      const b = btn('hz-claim'); b.setAttribute('role', 'radio'); b.dataset.k = k;
      b.append(el('span', null, t));
      if (k === 'juz') { b.append(juzSel, el('span', null, 'juz')); juzSel.addEventListener('click', (e) => { e.stopPropagation(); pickC('juz'); }); }
      b.addEventListener('click', () => pickC(k));
      cl.append(b);
    }
    cq.append(cl); pickC('none');
    // where they began memorising: the memory check (and new lessons) follow it
    const sq = q(kid ? 'Where did you start learning by heart?' : 'Where did you start memorising?', kid ? null : 'The check follows it, and so do your new lessons.');
    const dg = el('div', 'hz-ears hz-dirs'); dg.setAttribute('role', 'radiogroup'); dg.setAttribute('aria-label', 'Where you started');
    for (const k of DIRECTIONS) {
      const b = btn('hz-ear'); b.setAttribute('role', 'radio'); b.dataset.dir = k; b.setAttribute('aria-checked', String(k === f.direction));
      const [a, rest] = (kid ? DIRECTION_INFO[k].kid : DIRECTION_INFO[k].name).split(': ');
      b.append(el('b', null, rest ? a : a), ...(rest ? [el('span', null, rest)] : []));
      b.addEventListener('click', () => { f.direction = k; dg.querySelectorAll('.hz-ear').forEach((x) => x.setAttribute('aria-checked', String(x === b))); });
      dg.append(b);
    }
    sq.append(dg);
    // boy or girl, if the account does not say
    if (!f.gender) {
      const gq = q(kid ? 'Are you a boy or a girl?' : 'Brother or sister?', kid ? null : 'Halqas are for brothers or for sisters.');
      const gg = el('div', 'hz-pills'); gg.setAttribute('role', 'radiogroup'); gg.setAttribute('aria-label', kid ? 'Boy or girl' : 'Brother or sister');
      for (const [k, t] of kid ? [['m', 'Boy'], ['f', 'Girl']] : [['m', 'Brother'], ['f', 'Sister']]) {
        const b = btn('hz-pill wide', t); b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', 'false');
        b.addEventListener('click', () => { f.gender = k; gg.querySelectorAll('.hz-pill').forEach((x) => x.setAttribute('aria-checked', String(x === b))); });
        gg.append(b);
      }
      gq.append(gg);
    }
    if (kid) w.append(el('p', 'hz-note', 'A parent will be asked too.'));
    w.append(el('p', 'hz-muted hz-small', kid
      ? 'Next: read a little to the Sheikh, then say what you know. It takes a few minutes.'
      : 'Next comes a short check with the Sheikh: about five lines read from the mushaf, then what you hold, from memory, from the end you began at. You can stop and carry on later.'));
    const msg = el('p', 'hz-msg'); msg.setAttribute('role', 'status');
    const row = el('div', 'hz-join-row');
    const send = btn('hz-btn accent big', 'Send my request', async () => {
      if (!f.gender) { msg.className = 'hz-msg err'; msg.textContent = kid ? 'Choose boy or girl.' : 'Choose brother or sister.'; return; }
      send.disabled = true; msg.className = 'hz-msg'; msg.textContent = 'Sending…';
      const r = await call('/me/enrol', { method: 'POST', body: { days: f.days, listener: f.listener, claim: f.claim === 'juz' ? `juz:${f.juz}` : f.claim, direction: f.direction, gender: f.gender, level: opts.level ?? null, name: opts.name ?? '', parent: opts.parent ?? '' } });
      send.disabled = false;
      if (!r.ok) { msg.className = 'hz-msg err'; msg.textContent = r.message; if (r.status === 409) load(); return; }
      S.req = r.request; S.screen = ''; draw();
    });
    row.append(send, btn('hz-btn link', 'Back', () => { S.screen = 'brief'; draw(); }));
    w.append(row, msg);
    return w;
  }

  // the pre-assessment: what to recite next, one tap each
  function steps() {
    const r = S.req, nx = r.next ?? { kind: 'reading', begin: true };
    const w = wrap();
    w.append(head(kid ? 'Your check with the Sheikh' : 'Your check with the Sheikh'));
    const ol = el('ol', 'hz-steps');
    const s1 = el('li', r.reading != null ? 'done' : 'now'); s1.append(el('b', null, kid ? 'Read to the Sheikh' : '1 · Reading'), el('span', null, r.reading != null ? 'Done' : kid ? 'A few lines, with the words in front of you' : 'About five lines from the mushaf, text visible'));
    const s2 = el('li', nx.kind === 'memory' || nx.kind === 'later' ? 'now' : ''); s2.append(el('b', null, kid ? 'Say it from memory' : '2 · From memory'), el('span', null, r.claim === 'none' ? 'Not needed: you start from the beginning' : kid ? 'The Sheikh starts, you carry on' : 'The Sheikh recites the opening words; carry on to the end of the passage'));
    ol.append(s1, s2); w.append(ol);
    const card = el('div', 'hz-stepcard');
    if (nx.kind === 'later') {
      card.append(el('h3', null, 'That is enough for today'), el('p', null, kid ? 'Well done. Come back to carry on.' : `Well done. Carry on another time from Juz ${nx.juz}: open the Hifz Halqa again.`));
      card.append(btn('hz-btn primary big', 'Continue later', () => opts.onLater?.()));
    } else if (nx.kind === 'reading') {
      card.append(el('h3', null, kid ? 'Read to the Sheikh' : 'Reading check'), el('p', null, kid ? 'Read the words you see, out loud. The Sheikh listens gently.' : 'Read the passage aloud from the mushaf. The gentle listener follows you; take your time.'));
      card.append(btn('hz-btn accent big', nx.begin ? 'Start' : 'Read now', () => go()));
    } else if (nx.kind === 'memory') {
      card.append(el('h3', null, `${kid ? 'From memory' : 'Memory check'} · Juz ${nx.juz}${nx.q ? ` · ${nx.q} of ${nx.of}` : ''}`),
        el('p', null, kid ? 'Listen to the Sheikh, then carry on by heart.' : 'The Sheikh recites the opening words of a passage. Carry on from memory to its end.'));
      card.append(btn('hz-btn accent big', nx.begin ? (r.tested ? 'Carry on' : 'Start') : 'Recite now', () => go()));
    }
    w.append(card);
    if (r.sittingsLeft != null && nx.kind !== 'later') w.append(el('p', 'hz-muted hz-small', kid ? 'You can stop and carry on later.' : 'You can stop at any time and carry on later from here. No audio is recorded.'));
    if (S.msg) { const m = el('p', 'hz-msg err', S.msg); m.setAttribute('role', 'status'); w.append(m); }
    const row = el('div', 'hz-join-row');
    if (nx.kind !== 'later') row.append(btn('hz-btn link', 'Continue later', () => opts.onLater?.()));
    row.append(btn('hz-btn link', 'Withdraw my request', async () => { if (!confirm('Withdraw your request to join?')) return; const x = await call('/me/enrol/withdraw', { method: 'POST', body: {} }); if (x.ok) load(); }));
    w.append(row);
    return w;
  }
  async function go() {
    if (S.busy) return;
    S.busy = true; S.msg = '';
    const x = await call('/me/enrol/begin', { method: 'POST', body: {} });
    S.busy = false;
    if (!x.ok) { S.msg = x.message; draw(); return; }
    S.req = x.request;
    const st = x.step;
    if (st.kind === 'reading' || st.kind === 'memory') onRecite(launchOf(st));
    else draw();
  }
  const launchOf = (st) => (st.kind === 'reading'
    ? { part: 'enrol', enrol: { step: 'reading' }, range: st.range, listen: 'free', listener: 'base', byHeart: false, check: young ? 'beginner' : 'intermediate', counts: true }
    : { part: 'enrol', enrol: { step: 'memory', q: st.q, juz: st.juz }, range: st.range, listen: 'correct', listener: st.listener, opening: true, byHeart: false, check: young ? 'intermediate' : 'advanced', counts: true });

  function thanks() {
    const w = wrap();
    w.append(head());
    const c = el('div', 'hz-thanks');
    c.append(el('p', 'hz-thanks-big', 'Thank you.'), el('p', null, SHEIKHS_LINE));
    if (S.req?.readingFirst) c.append(el('p', null, kid ? 'Keep practising your reading with Alif Ba and Learn with the Sheikh.' : 'Meanwhile, strengthen your reading from the mushaf with Learn with the Sheikh.'));
    else c.append(el('p', null, kid ? 'You can practise with Learn with the Sheikh meanwhile.' : 'You can start practising with Learn with the Sheikh meanwhile.'));
    w.append(c);
    if (onPractise) w.append(btn('hz-btn primary big', 'Learn with the Sheikh', () => onPractise()));
    return w;
  }

  function draw() {
    const r = S.req;
    let v;
    if (S.screen === 'form') v = form();
    else if (r?.status === 'assessing') v = steps();
    else if (r?.status === 'pending') v = thanks();
    else if (r?.status === 'approved') { opts.onMember?.(); v = thanks(); }
    else v = S.screen === 'form' ? form() : brief();
    root.replaceChildren(v);
  }
  async function load() {
    const x = await call('/me/enrol');
    if (x.ok) { S.req = x.request; if (x.member) { opts.onMember?.(); return; } }
    if (S.req && S.req.status !== 'declined' && S.req.status !== 'withdrawn') S.screen = '';
    draw();
  }
  // the room's result → the line shown under it; the next step shows on the join screen after Done
  async function postResult(launch, res) {
    const st = launch.enrol;
    const x = await call('/me/enrol/answer', { method: 'POST', body: { step: st.step, q: st.q ?? null, tally: numbers(res?.tally) } });
    if (!x.ok) return x.message || 'Could not be sent. Press Done and try again.';
    S.req = x.request; S.screen = '';
    if (x.step?.kind === 'done') return 'Thank you. That is the end of the check. Press Done.';
    if (x.step?.kind === 'later') return 'Thank you. That is enough for today. Press Done.';
    return 'Thank you. Press Done for the next one.';
  }
  return {
    show(req) { S.req = req ?? null; if (!req || req.status === 'declined' || req.status === 'withdrawn') { if (S.screen !== 'form') S.screen = 'brief'; } else S.screen = ''; draw(); },
    refresh: load,
    postResult,
  };
}
