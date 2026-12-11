// The Halqa tab on /teach/: the Ustadh's (and the head's and examiner's) side of the Hifz Halqa.
//   Sign-in: the Apps Script staff-login (Staff tab, own password), the same web app the site already uses; the staff
//   token then goes to the Worker's /api/hifz/* (cross-origin, Bearer).
//   The halqa: the 'ard queue (one row per student, sorted by what needs the Ustadh most), the student card (map
//   strip, plan, today, brakes, lessons to confirm, weak and mutashabih lists, notes, exams, certificates), the
//   placement form and the plan editor; for the head, a new halqa and adding students.
// The exam panel is src/lib/hifz/exam-panel.mjs (/teach/#exam=<id>).
// Phase 1b: the Sheikh listens for the halqa by default. "Who listens" switches the whole halqa to the Ustadh; "I'll
// hear this student myself" hands one student to him. Step in shows what waits for him (students he hears) and what
// the Sheikh heard this week (each can be sent back). A juz exam passed with the Sheikh is "Ready to sign": the
// certificate needs the Ustadh's own signature (one tap, or after hearing the student in the exam panel).
import { hifzCall, localDay } from './api.mjs';
import { BANDS, START_VARIANTS, juzTitle } from './plan.mjs';
import { rangeLabel } from './today.mjs';
import { EAR_INFO, START_ORDER, FORWARD } from './enrol.mjs';
import { store } from '../client.mjs';

const KEY = 'hifz-staff';
export const staffMe = () => store.get(KEY, null);
export const staffOut = () => store.del(KEY);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const btn = (cls, text, on) => { const b = el('button', cls, text); b.type = 'button'; if (on) b.addEventListener('click', on); return b; };
const AGE = { u10: 'Under 10', '10-11': 'Age 10–11', '12-14': 'Age 12–14', '15+': '15 and over', adult: 'Adult' };
const PART = { sabaq: 'New', sabqi: 'Recent', manzil: 'Old', ard: "'Ard", placement: 'Placement' };
const EAR_SHORT = { 'sheikh-h': '+ harakat', base: 'gentle', none: 'no correction' };
const VERDICT = { pass: 'Waiting for the Ustadh', repeat: 'To repeat', confirmed: 'Confirmed', sent_back: 'Sent back' };
const key = (s) => { const [a, b] = String(s).split(':').map(Number); return { s: a, a: b }; };
const fromTo = (f, t) => { const a = key(f), b = key(t); return { s1: a.s, a1: a.a, s2: b.s, a2: b.a }; };
const fmtDate = (d) => (d ? new Date(String(d).replace(' ', 'T') + (String(d).length <= 10 ? 'T12:00' : 'Z')).toLocaleDateString('en-CA', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

export function mountHalqaTab(root, { logUrl = '', surahs = [], examUrl = (id) => `#exam=${id}` } = {}) {
  const S = { halqas: [], halqa: null, roster: null, queue: [], heard: [], sel: null, card: null, req: null };
  const call = async (path, opts = {}) => {
    const r = await hifzCall(path, { token: staffMe()?.token, ...opts });
    if (r.status === 401) { staffOut(); draw(); }
    return r;
  };
  const label = (r) => rangeLabel(r, surahs);
  root.classList.add('hz', 'hz-halqa');

  function draw() { if (!staffMe()) signIn(); else load(); }

  // ── sign in ──
  function signIn() {
    root.replaceChildren();
    const w = el('div', 'hz-wrap'), box = el('div', 'hz-card hz-signin');
    box.append(el('p', 'hz-kicker', 'Hifz Halqa'), el('h1', null, 'Sign in as Ustadh or examiner'),
      el('p', 'hz-muted', 'Use your own username and password from the Staff tab. (The class Teacher password opens Class progress, not the halqa.)'));
    const f = el('form');
    const u = Object.assign(el('input'), { autocomplete: 'username', required: true }), p = Object.assign(el('input'), { type: 'password', autocomplete: 'current-password', required: true });
    const fu = el('label', 'hz-field', 'Username'); fu.append(u);
    const fp = el('label', 'hz-field', 'Password'); fp.append(p);
    const go = el('button', 'hz-btn primary', 'Sign in'); go.type = 'submit';
    const msg = el('p', 'hz-msg'); msg.setAttribute('role', 'status');
    f.append(fu, fp, go, msg);
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!logUrl) { msg.className = 'hz-msg err'; msg.textContent = 'This copy of the site is not connected to the class server.'; return; }
      go.disabled = true; msg.className = 'hz-msg'; msg.textContent = 'Checking…';
      let r;
      try {
        const res = await fetch(logUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'staff-login', username: u.value.trim().toLowerCase(), password: p.value }), redirect: 'follow' });
        r = await res.json();
      } catch { r = { ok: false, error: 'offline' }; }
      go.disabled = false; p.value = '';
      if (!r.ok) {
        msg.className = 'hz-msg err';
        msg.textContent = r.error === 'too-many' ? 'Too many wrong passwords. Wait 15 minutes and try again.' : r.error === 'staff-inactive' ? 'This staff account is not active. Ask the head.' : r.error === 'offline' ? 'The class server could not be reached.' : 'That username and password do not match the Staff tab.';
        return;
      }
      store.set(KEY, { token: r.token, username: r.username, name: r.name, role: r.role, gender: r.gender, scope: r.scope });
      if (r.name) await call('/staff/name', { method: 'POST', body: { name: r.name } });
      load();
    });
    box.append(f); w.append(box); root.append(w);
  }

  // ── the halqa ──
  async function load(keepSel = true) {
    const me = staffMe();
    if (!me) return signIn();
    if (!root.childElementCount || root.querySelector('.hz-signin')) { root.replaceChildren(el('div', 'hz-wrap')); root.firstChild.append(el('p', 'hz-msg', 'Loading the halqa…')); }
    const [h, rq] = await Promise.all([call('/halqas'), me.role === 'examiner' ? { ok: false } : call('/enrol/requests')]);
    if (!h.ok) { root.firstChild?.replaceChildren(el('p', 'hz-msg err', h.message)); return; }
    S.halqas = h.halqas;
    S.req = rq.ok ? rq : null;
    const want = store.get('hifz-halqa', '');
    S.halqa = S.halqas.find((x) => x.id === want) ?? S.halqas[0] ?? null;
    if (!S.halqa) return empty();
    const [ro, q] = await Promise.all([call(`/halqa/${S.halqa.id}/roster?day=${localDay()}`), me.role === 'examiner' ? { ok: true, queue: [] } : call(`/halqa/${S.halqa.id}/queue`)]);
    if (!ro.ok) { root.firstChild?.replaceChildren(el('p', 'hz-msg err', ro.message)); return; }
    S.roster = ro; S.queue = q.waiting ?? q.queue ?? []; S.heard = q.heard ?? [];
    if (!keepSel || !S.roster.members.some((m) => m.learner === S.sel)) S.sel = order(S.roster.members)[0]?.learner ?? null;
    render();
    if (S.sel) openCard(S.sel);
  }
  function empty() {
    const w = el('div', 'hz-wrap');
    const head = el('div', 'hz-hq-head'), t = el('div');
    t.append(el('p', 'hz-kicker', 'Hifz Halqa'), el('h1', null, 'No halqa yet'));
    head.append(t, actions());
    const rc = requestsCard();
    w.append(head);
    if (rc) w.append(rc);
    w.append(el('p', 'hz-empty', staffMe().role === 'head' ? 'Create the first halqa and name its Ustadh (you can name yourself).' : 'The head has not given you a halqa yet. Ask them to add your username to a halqa, or to your scope in the Staff tab.'));
    root.replaceChildren(w);
  }
  function actions() {
    const me = staffMe(), a = el('div', 'hz-hq-act');
    if (S.halqas.length > 1) {
      const sel = el('select', 'hz-in'); sel.setAttribute('aria-label', 'Halqa');
      for (const x of S.halqas) sel.append(new Option(x.name, x.id));
      sel.value = S.halqa?.id ?? '';
      sel.addEventListener('change', () => { store.set('hifz-halqa', sel.value); load(false); });
      sel.style.width = 'auto'; a.append(sel);
    }
    if (S.roster && me.role !== 'examiner') a.append(listenSwitch());
    if (me.role === 'head') {
      if (S.halqa) a.append(btn('hz-btn', 'Add student', addStudent));
      a.append(btn('hz-btn', 'New halqa', newHalqa));
    }
    a.append(btn('hz-btn link', `Sign out (${me.name || me.username})`, () => { staffOut(); signIn(); }));
    return a;
  }
  // who listens, for the whole halqa
  function listenSwitch() {
    const cur = S.roster.halqa.listener ?? 'sheikh';
    const w = el('div', 'hz-listen'); w.append(el('span', null, 'Who listens'));
    const sw = el('div', 'hz-switch'); sw.setAttribute('role', 'group'); sw.setAttribute('aria-label', 'Who listens to the daily parts');
    for (const [k, t] of [['sheikh', 'Sheikh'], ['ustadh', 'Ustadh']]) {
      const b = btn('', t, async () => { if (k === cur) return; const r = await call(`/halqa/${S.halqa.id}/listener`, { method: 'POST', body: { listener: k } }); if (r.ok) load(); else alert(r.message); });
      b.setAttribute('aria-pressed', String(k === cur)); sw.append(b);
    }
    w.append(sw);
    return w;
  }
  const qFor = (l) => S.queue.filter((x) => x.learner === l);
  const rank = (m) => (m.status === 'placement' ? 5 : 0) + (m.dohr ? 6 : 0) + qFor(m.learner).length * 2 + (m.examReady?.length || S.roster.exams?.some((e) => e.learner === m.learner) ? 3 : 0) + ((m.missed ?? 0) >= 2 ? 2 : 0);
  const order = (ms) => [...ms].sort((a, b) => rank(b) - rank(a) || a.name.localeCompare(b.name));
  const booked = (m) => S.roster.exams?.find((e) => e.learner === m.learner);
  function flagOf(m) {
    if (m.status === 'placement') return ['Placement to do', 'hz-due'];
    if (m.dohr) return ['Old revision weak twice', 'hz-err'];
    if (S.roster.toSign?.some((x) => x.learner === m.learner)) return ['Passed: ready to sign', 'hz-pass'];
    if (m.examGate) return [`New lessons wait for the Juz ${m.examGate} exam`, 'hz-due'];
    const b = booked(m);
    if (b) return [`${b.scope} exam ${b.status === 'open' ? 'in progress' : 'booked'}`, ''];
    if (m.examReady?.length) return [`Juz ${m.examReady[0]} exam ready`, ''];
    if ((m.missed ?? 0) >= 2) return [`Missed ${m.missed} days`, 'hz-err'];
    if (m.halved) return ['Recent revision weak', 'hz-due'];
    if (m.learner.startsWith('c:') && !m.consent) return ['No parent consent yet', 'hz-due'];
    return ['', ''];
  }
  function render() {
    const me = staffMe(), r = S.roster, h = r.halqa;
    const w = el('div', 'hz-wrap');
    const head = el('div', 'hz-hq-head'), t = el('div');
    t.append(el('p', 'hz-kicker', [h.org, h.audience === 'children' ? 'Children' : 'Adults', h.gender === 'f' ? 'Sisters' : h.gender === 'm' ? 'Brothers' : ''].filter(Boolean).join(' · ')));
    const h1 = el('h1', null, h.name); h1.append(el('small', null, `${r.members.length} student${r.members.length === 1 ? '' : 's'}`));
    t.append(h1, el('p', 'hz-muted hz-small', `${h.ustadhName} leads this halqa`));
    head.append(t, actions());
    const grid = el('div', 'hz-hq-grid');
    // Step in: what waits for the Ustadh, and what the Sheikh heard this week
    const qc = el('section', 'hz-card');
    const qh = el('div', 'hz-card-h'); qh.append(el('h2', null, 'Step in'), el('span', null, (h.listener ?? 'sheikh') === 'sheikh' ? 'The Sheikh listens for this halqa' : 'You listen for this halqa'));
    qc.append(qh, stepIn());
    const sh = el('div', 'hz-card-h'); sh.style.marginTop = '18px'; sh.append(el('h2', null, 'Students'), el('span', null, 'Sorted by what needs you most'));
    qc.append(sh);
    if (!r.members.length) qc.append(el('p', 'hz-empty', me.role === 'head' ? 'No students yet. Add them with their Ta\'aleem username.' : 'No students yet. The head adds them.'));
    else {
      const wrap = el('div', 'hz-tablewrap'), tb = el('table', 'hz-table');
      tb.innerHTML = '<thead><tr><th>Student</th><th>Listens</th><th>Waiting for you</th><th>Week</th><th>Flag</th><th><span class="visually-hidden">Action</span></th></tr></thead>';
      const body = el('tbody');
      for (const m of order(r.members)) {
        const tr = el('tr'); if (m.learner === S.sel) tr.className = 'sel';
        const who = el('td', 'who'); who.append(btn('', m.name, () => { S.sel = m.learner; render(); openCard(m.learner); }));
        const qs = qFor(m.learner);
        const conf = qs.length ? qs.map((x) => label(fromTo(x.from, x.to))).join(', ') : '—';
        const [flag, fc] = flagOf(m);
        const act = el('td', 'act');
        const pick = (fn) => () => { S.sel = m.learner; render(); openCard(m.learner).then(fn); };
        if (m.status === 'placement' && me.role !== 'examiner') act.append(btn('hz-btn small', 'Place', pick(() => placement())));
        else if (booked(m)) act.append(Object.assign(el('a', 'hz-btn small primary', 'Exam'), { href: examUrl(booked(m).id) }));
        else if (m.examReady?.length && me.role !== 'examiner') act.append(btn('hz-btn small primary', 'Book exam', pick(() => bookExam(m.examReady[0]))));
        else if (qs.length && me.role !== 'examiner') act.append(btn('hz-btn small', 'Hear', pick(() => root.querySelector('#hz-confirm')?.scrollIntoView({ block: 'center' }))));
        else if (m.dohr) act.append(btn('hz-btn small', 'Review', pick()));
        else act.append(btn('hz-btn small', 'Open', pick()));
        tr.append(who, el('td', null, m.listener === 'ustadh' ? 'You' : `Sheikh${m.ear && m.ear !== 'sheikh' ? ` · ${EAR_SHORT[m.ear]}` : ''}`), el('td', null, conf), el('td', null, m.status === 'active' ? `${m.week}/${m.daysPerWeek ?? '–'}` : '—'), el('td', `flag ${fc}`, flag), act);
        body.append(tr);
      }
      tb.append(body); wrap.append(tb); qc.append(wrap);
    }
    const side = el('aside', 'hz-card hz-sc'); side.id = 'hz-card';
    side.append(el('p', 'hz-msg', S.sel ? 'Loading…' : 'Choose a student.'));
    grid.append(qc, side);
    // the three numbers
    const k = el('div', 'hz-kpis');
    const act = r.members.filter((m) => m.status === 'active');
    const all3 = act.filter((m) => m.today && Object.values(m.today).every((x) => x === 'done' || x === 'none')).length;
    const waiting = new Set(S.queue.map((x) => x.learner)).size;
    const heardN = S.heard.length;
    const kpi = (title, n, rest, extra) => { const d = el('div', 'hz-kpi'); d.append(el('p', null, title)); const v = el('div'); v.append(el('b', null, String(n)), el('span', null, rest)); d.append(v); if (extra) d.append(extra); return d; };
    k.append(kpi('Today at home', all3, `of ${act.length} done all three`), kpi('Heard by the Sheikh', heardN, heardN === 1 ? 'lesson this week' : 'lessons this week'),
      kpi('Waiting for you', waiting, waiting === 1 ? 'student' : 'students'));
    const rc = requestsCard();
    w.append(head);
    if (rc) w.append(rc);
    w.append(grid, k);
    if (r.toSign?.length && me.role !== 'examiner') w.append(readyToSign());
    if (r.exams?.length) {
      const ex = el('section', 'hz-card'); ex.style.marginTop = '24px';
      ex.append(el('h2', null, 'Exams booked'));
      const ul = el('ul', 'hz-list');
      for (const e of r.exams) { const li = el('li'); li.append(el('span', null, `${e.name} · ${e.scope} · attempt ${e.attempt} · ${e.mode === 'sheikh' ? 'with the Sheikh, ' : ''}${e.status === 'open' ? 'in progress' : 'booked'}`), Object.assign(el('a', 'hz-btn small primary', e.status === 'open' ? 'Continue' : 'Start the exam'), { href: examUrl(e.id) })); ul.append(li); }
      ex.append(ul); w.append(ex);
    }
    root.replaceChildren(w);
  }

  // ── Requests: students who asked to join, with the Sheikh's pre-assessment and a suggested section ──
  function requestsCard() {
    const me = staffMe(), q = S.req;
    if (!q || me.role === 'examiner') return null;
    const c = el('section', 'hz-card hz-reqs'); c.id = 'hz-requests';
    const hh = el('div', 'hz-card-h'), t = el('h2', null, 'Requests');
    const n = q.counts?.pending ?? 0;
    t.append(el('span', `hz-badge${n ? '' : ' zero'}`, String(n)));
    t.lastChild.setAttribute('aria-label', `${n} waiting`);
    hh.append(t, el('span', null, 'Students who asked to join. The Sheikh has checked their reading and what they hold.'));
    c.append(hh);
    const bar = el('div', 'hz-reqs-bar');
    const ready = q.requests.filter((r) => r.status === 'pending' && !r.readingFirst);
    if (ready.length) bar.append(btn('hz-btn primary small', `Approve all (${ready.length})`, async (ev) => {
      if (!confirm(`Approve ${ready.length} request${ready.length === 1 ? '' : 's'} whose reading passed, each into the suggested section?`)) return;
      ev.target.disabled = true; const r = await call('/enrol/approve-all', { method: 'POST', body: {} }); ev.target.disabled = false;
      if (!r.ok) alert(r.message); else { if (r.skipped?.length) alert(`${r.approved} approved. Not approved: ${r.skipped.map((x) => x.why).join('; ')}`); load(); }
    }));
    if (me.role === 'head') {
      const sw = el('label', 'hz-auto');
      const cb = Object.assign(el('input'), { type: 'checkbox', checked: !!q.settings?.autoApprove });
      cb.addEventListener('change', async () => { const r = await call('/enrol/settings', { method: 'POST', body: { autoApprove: cb.checked } }); if (!r.ok) { cb.checked = !cb.checked; alert(r.message); } else q.settings = r.settings; });
      sw.append(cb, el('span', null, 'Approve automatically'), el('small', 'hz-muted', `(a finished check whose reading passed joins its suggested section at once; "reading first" always waits) · a section takes ${q.settings?.sectionMax ?? 15}`));
      bar.append(sw);
    }
    if (bar.childElementCount) c.append(bar);
    if (!q.requests.length) { c.append(el('p', 'hz-empty', 'No requests waiting. Students ask to join from their Hifz Halqa tile.')); return c; }
    const wrap = el('div', 'hz-tablewrap'), tb = el('table', 'hz-table hz-reqtable');
    tb.innerHTML = '<thead><tr><th>Student</th><th>Who</th><th>Listener · days</th><th>Began</th><th>Reading</th><th>Holds</th><th>Start</th><th>Section</th><th><span class="visually-hidden">Action</span></th></tr></thead>';
    const body = el('tbody');
    for (const r of q.requests) {
      const tr = el('tr');
      const who = el('td', 'who'); who.append(el('b', null, r.name || r.username), el('small', 'hz-muted', ` ${r.username}`));
      const kind = `${r.kind === 'child' ? `Child${r.level ? `, Level ${r.level}` : ''} · ${AGE[r.age] ?? r.age ?? ''}` : 'Adult'} · ${r.gender === 'f' ? (r.kind === 'child' ? 'Girl' : 'Sister') : r.kind === 'child' ? 'Boy' : 'Brother'}${r.parent ? ` · parent ${r.parent}` : ''}`;
      const reading = r.status === 'assessing' ? (r.reading == null ? 'Not yet' : r.reading ? 'Passed' : 'Reading first') : r.readingFirst ? 'Reading first' : 'Passed';
      const holds = r.status === 'assessing' ? `Checking… (${r.tested} juz so far)` : r.held?.length ? `Held: ${r.heldText}` : r.claim === 'none' ? 'Nothing yet' : `Nothing yet (${r.claimText.toLowerCase()} claimed)`;
      const goes = r.goes ? (r.goes === 'from-start' ? ', forward' : ', from the end') : '';
      const act = el('td', 'act');
      if (r.status === 'pending') {
        act.append(btn('hz-btn small primary', 'Approve', async (ev) => { ev.target.disabled = true; const x = await call(`/enrol/request/${r.id}/approve`, { method: 'POST', body: {} }); ev.target.disabled = false; if (x.ok) load(); else alert(x.message); }), document.createTextNode(' '),
          btn('hz-btn small', 'Change', () => changeReq(r)), document.createTextNode(' '));
      }
      act.append(btn('hz-btn small', 'Decline', () => declineReq(r)));
      const hc = el('td', null, holds);
      if (r.note) hc.append(el('small', 'hz-muted hz-reqnote', r.note));
      tr.append(who, el('td', null, kind), el('td', null, `${EAR_INFO[r.listener]?.name ?? r.listener} · ${r.days} days`), el('td', null, r.directionText ?? '—'),
        el('td', reading === 'Passed' ? 'hz-pass' : reading === 'Reading first' ? 'hz-due' : null, reading), hc,
        el('td', null, r.status === 'pending' ? (r.startJuz ? `Juz ${r.startJuz}${goes}` : 'All held') : '—'),
        el('td', null, r.section ? `${r.section.name}${r.section.new ? ' (new)' : ''}` : '—'), act);
      body.append(tr);
    }
    tb.append(body); wrap.append(tb); c.append(wrap);
    return c;
  }
  function changeReq(r) {
    const me = staffMe();
    dialog(`Place ${r.name || r.username}`, (f) => {
      const secs = (S.req.sections ?? []).filter((h) => r.kind === 'adult' || h.audience === 'children');
      const opts = secs.map((h) => [h.id, `${h.name} (${h.members})`]);
      if (r.section?.new && me.role === 'head') opts.unshift(['', `New: ${r.section.name}`]);
      field(f, 'Section', select(opts, r.section?.id ?? ''), 'halqa');
      const g = el('div', 'hz-grid2'); f.append(g);
      field(g, 'Direction of new lessons', select([['from-end', 'From the end (Juz 30, 29, 28, then Al-Baqarah)'], ['from-start', 'From the beginning (forward)']], r.goes ?? 'from-end'), 'direction');
      field(g, 'New lessons start at', select((r.goes === 'from-start' ? FORWARD : START_ORDER).map((j) => [j, juzTitle(j)]), r.startJuz ?? 30), 'startJuz');
      f.append(el('p', 'hz-muted hz-small', `Began: ${r.directionText ?? '—'}. The Sheikh's check: ${r.held?.length ? `held ${r.heldText}` : 'no juz held yet'}.${r.note ? ` ${r.note}` : ''} The listener they chose (${EAR_INFO[r.listener]?.name ?? r.listener}) stays theirs.`));
    }, (f) => call(`/enrol/request/${r.id}/approve`, { method: 'POST', body: { halqa: f.elements.halqa.value || null, startJuz: Number(f.elements.startJuz.value), direction: f.elements.direction.value } }), 'Approve');
  }
  function declineReq(r) {
    dialog(`Decline ${r.name || r.username}'s request`, (f) => {
      field(f, 'A short reason they will see (optional)', Object.assign(el('textarea'), { rows: 2, maxLength: 200, placeholder: 'e.g. Please finish the reading course first.' }), 'reason');
    }, (f) => call(`/enrol/request/${r.id}/decline`, { method: 'POST', body: { reason: f.elements.reason.value } }), 'Decline');
  }

  // the two Step in lists
  function stepIn() {
    const me = staffMe(), box = el('div', 'hz-stepin');
    const line = (x, what) => `${x.name} · ${label(fromTo(x.from, x.to))} · ${fmtDate(x.day)}${what}`;
    box.append(el('h3', null, 'Waiting for you'));
    const w = el('ul', 'hz-list');
    for (const x of S.queue) {
      const li = el('li'), t = x.tally ?? {};
      li.append(el('span', null, line(x, ` · ${(t.wrong ?? 0) + (t.prompt ?? 0)} slips`)));
      if (me.role !== 'examiner') {
        const bs = el('span');
        bs.append(btn('hz-btn small primary', 'Confirm', async () => { const y = await call(`/lesson/${x.id}/confirm`, { method: 'POST', body: { day: localDay() } }); if (y.ok) load(); }), document.createTextNode(' '),
          btn('hz-btn small', 'Send back', async () => { const y = await call(`/lesson/${x.id}/sendback`, { method: 'POST', body: { day: localDay() } }); if (y.ok) load(); }));
        li.append(bs);
      }
      w.append(li);
    }
    if (!S.queue.length) w.append(el('li', 'hz-muted', 'Nothing waits for you. Students you hear yourself show here.'));
    box.append(w, el('h3', null, 'Heard by the Sheikh this week'));
    const hl = el('ul', 'hz-list');
    for (const x of S.heard.slice(0, 30)) {
      const li = el('li'), t = x.tally ?? {};
      li.append(el('span', null, line(x, ` · ${t.words ?? 0} words, ${(t.wrong ?? 0) + (t.prompt ?? 0)} slips`)));
      if (me.role !== 'examiner') li.append(btn('hz-btn small', 'Send back', async () => { if (!confirm(`Send back ${label(fromTo(x.from, x.to))} for ${x.name}? It is no longer confirmed, and comes back as a new lesson.`)) return; const y = await call(`/lesson/${x.id}/sendback`, { method: 'POST', body: { day: localDay() } }); if (y.ok) load(); else alert(y.message); }));
      hl.append(li);
    }
    if (!S.heard.length) hl.append(el('li', 'hz-muted', 'No new lessons heard by the Sheikh this week.'));
    box.append(hl);
    return box;
  }
  // a juz exam passed (with the Sheikh, or graded by an examiner) waits for a human signature
  function readyToSign() {
    const c = el('section', 'hz-card'); c.style.marginTop = '24px';
    const hh = el('div', 'hz-card-h'); hh.append(el('h2', null, 'Ready to sign'), el('span', null, 'A certificate needs your signature: the Sheikh never signs one'));
    c.append(hh);
    const ul = el('ul', 'hz-list');
    for (const x of S.roster.toSign) {
      const li = el('li');
      li.append(el('span', null, `${x.name} · ${x.scope} · ${x.total ?? ''} ${x.band}${x.mode === 'sheikh' ? ' · passed with the Sheikh' : ''}`));
      const bs = el('span');
      bs.append(Object.assign(el('a', 'hz-btn small', 'Hear first'), { href: examUrl(x.id) }), document.createTextNode(' '),
        btn('hz-btn small primary', 'Sign', async (ev) => { ev.target.disabled = true; const y = await call(`/exam/${x.id}/certify`, { method: 'POST', body: {} }); if (y.ok) load(); else { ev.target.disabled = false; alert(y.message); } }));
      li.append(bs); ul.append(li);
    }
    c.append(ul);
    return c;
  }

  // ── the student card ──
  async function openCard(learner) {
    const r = await call(`/learner/${encodeURIComponent(learner)}/card?day=${localDay()}`);
    const box = root.querySelector('#hz-card');
    if (!box) return;
    if (!r.ok) { box.replaceChildren(el('p', 'hz-msg err', r.message)); return; }
    S.card = r;
    const me = staffMe(), teach = me.role !== 'examiner';
    box.replaceChildren();
    const top = el('div', 'hz-sc-top'), av = el('div', 'hz-av', (r.name || '?').trim()[0]?.toUpperCase());
    const tt = el('div'); tt.append(el('h3', null, r.name), el('p', null, [AGE[r.age], r.member.daysPerWeek ? `${r.member.daysPerWeek} days a week` : '', `joined ${fmtDate(r.member.joined)}`].filter(Boolean).join(' · ')));
    top.append(av, tt); box.append(top);
    if (teach) {
      if ((r.halqaListener ?? 'sheikh') === 'sheikh') {
        const l = el('label', 'hz-toggle'), i = Object.assign(el('input'), { type: 'checkbox', checked: !!r.stepIn });
        i.addEventListener('change', async () => { i.disabled = true; const y = await call(`/learner/${encodeURIComponent(r.learner)}/stepin`, { method: 'POST', body: { on: i.checked } }); i.disabled = false; if (y.ok) load(); else { i.checked = !i.checked; alert(y.message); } });
        l.append(i, document.createTextNode("I'll hear this student myself"));
        box.append(l, el('p', 'hz-muted hz-small', r.stepIn ? 'You hear this student: a new lesson waits for you to confirm it.' : 'The Sheikh hears this student: a new lesson he passes is confirmed at once.'));
      } else box.append(el('p', 'hz-muted hz-small', 'You hear every student in this halqa.'));
    }
    if (r.member.status === 'placement') {
      box.append(el('p', 'hz-note', r.placement ? `Placement ${fmtDate(r.placement.day)}: ${r.placement.note || 'not yet ready'}.` : 'Not placed yet. Hear them read, then record the placement.'));
      if (teach) box.append(btn('hz-btn primary', 'Record placement', placement));
      return;
    }
    box.append(el('h4', null, `${r.juzTitle} map`));
    const strip = el('div', 'hz-strip'); for (const p of r.strip) { const i = el('i', p.state); i.title = `Page ${p.page}: ${p.state}`; strip.append(i); }
    box.append(strip);
    const lg = el('div', 'hz-legend');
    for (const [c, t] of [['#173D32', 'Confirmed'], ['#B42318', 'Weak'], ['#A9B9AE', 'Heard by the Sheikh'], ['#F3F5F3', 'Not started']]) { const s = el('span', null, t); s.style.setProperty('--c', c); lg.append(s); }
    box.append(lg);
    const rows = el('div', 'hz-rows');
    const row = (a, b, cls) => { const d = el('div'); d.append(el('span', null, a), el('span', cls, b)); rows.append(d); };
    row('Plan', `${r.linesPerDay} line${r.linesPerDay === 1 ? '' : 's'} a day · ${r.plan.daysPerWeek} days a week · ${r.left.lines ? `Juz ${r.juz} in about ${r.left.weeks} week${r.left.weeks === 1 ? '' : 's'}` : `Juz ${r.juz} held`}`);
    const td = ['sabaq', 'sabqi', 'manzil'].map((k) => (r.today[k] ? `${PART[k]}: ${label(r.today[k])}${r.today[k].done ? ' ✓' : ''}` : null)).filter(Boolean).join(' · ');
    row('Today', td || '—');
    if (r.brakes.dohr) row('Brakes', 'Dohr: old revision weak twice this week. New lessons are paused.', 'hz-err');
    else if (r.brakes.halve) row('Brakes', 'Recent revision was weak: today\'s new lesson is halved.', 'hz-due');
    else if (r.brakes.paused) row('Brakes', 'New lessons paused in the plan.', 'hz-due');
    const watch = r.lists.filter((x) => x.kind !== 'weak').map((x) => x.ref).slice(0, 4).join(' · ');
    if (watch) row('Watch', watch);
    box.append(rows);
    if (teach && r.brakes.dohr) box.append(btn('hz-btn small', 'Release new lessons', async () => { const x = await call(`/learner/${encodeURIComponent(r.learner)}/release`, { method: 'POST', body: {} }); if (x.ok) load(); }));
    // to confirm
    const qs = qFor(r.learner);
    if (teach && qs.length) {
      const h = el('h4', null, "To confirm at the 'ard"); h.id = 'hz-confirm'; box.append(h);
      const ul = el('ul', 'hz-list');
      for (const x of qs) {
        const li = el('li'), t = x.tally ?? {};
        li.append(el('span', null, `${label(fromTo(x.from, x.to))} · ${fmtDate(x.day)} · ${t.words ?? 0} words, ${(t.wrong ?? 0) + (t.prompt ?? 0)} slips${x.session ? ` · ${x.session}` : ''}`));
        const bs = el('span');
        bs.append(btn('hz-btn small primary', 'Confirm', async () => { const y = await call(`/lesson/${x.id}/confirm`, { method: 'POST', body: { day: localDay() } }); if (y.ok) load(); }), document.createTextNode(' '),
          btn('hz-btn small', 'Send back', async () => { const y = await call(`/lesson/${x.id}/sendback`, { method: 'POST', body: { day: localDay() } }); if (y.ok) load(); }));
        li.append(bs); ul.append(li);
      }
      box.append(ul);
    }
    // note
    if (teach) {
      box.append(el('h4', null, 'Note'));
      const ta = el('textarea', 'hz-in'); ta.rows = 3; ta.setAttribute('aria-label', 'Note'); box.append(ta);
      const vis = el('div', 'hz-vis');
      for (const [v, t] of [['parent', 'Parent'], ['learner', 'Student'], ['staff', 'Only staff']]) { const l = el('label'); const i = Object.assign(el('input'), { type: 'radio', name: 'hz-vis', value: v, checked: v === 'learner' }); l.append(i, document.createTextNode(t)); vis.append(l); }
      vis.append(btn('hz-btn small primary', 'Save', async () => {
        if (!ta.value.trim()) return;
        const y = await call(`/learner/${encodeURIComponent(r.learner)}/note`, { method: 'POST', body: { body: ta.value, visibility: box.querySelector('input[name=hz-vis]:checked')?.value } });
        if (y.ok) openCard(r.learner);
      }));
      box.append(vis);
      const two = el('div', 'hz-two'); two.append(btn('hz-btn', 'Edit plan', planEditor), btn('hz-btn', 'Placement', placement)); box.append(two);
    }
    // the head can take a student out of this halqa (their record stays; they can ask to join again later)
    if (me.role === 'head' && S.halqa) {
      const rm = btn('hz-btn danger', 'Remove from this halqa', async () => {
        if (!confirm(`Remove ${r.name || 'this student'} from ${S.halqa.name}? Their lessons and map are kept, and they can ask to join again.`)) return;
        rm.disabled = true;
        const y = await call(`/halqa/${encodeURIComponent(S.halqa.id)}/member/remove`, { method: 'POST', body: { learner: r.learner } });
        if (y.ok) { S.sel = null; box.replaceChildren(el('p', 'hz-msg', `${r.name || 'The student'} was removed from ${S.halqa.name}.`)); load(); } else { rm.disabled = false; alert(y.message); }
      });
      box.append(rm);
    }
    // lists
    box.append(el('h4', null, 'Weak pages and mutashabihat'));
    const ul = el('ul', 'hz-list');
    for (const x of r.lists) { const li = el('li'); li.append(el('span', null, `${x.kind === 'weak' ? 'Weak' : x.kind === 'mutashabih' ? 'Mutashabih' : 'Tajweed'}: ${x.ref.replace(/^p:/, 'page ')}${x.note ? ` · ${x.note}` : ''}`)); if (teach) li.append(btn('hz-btn small', 'Done', async () => { await call(`/list/${x.id}/resolve`, { method: 'POST', body: {} }); openCard(r.learner); })); ul.append(li); }
    if (!r.lists.length) ul.append(el('li', 'hz-muted', 'Nothing on the lists.'));
    box.append(ul);
    if (teach) {
      const f = el('form', 'hz-vis');
      const kind = el('select', 'hz-in'); for (const [v, t] of [['weak', 'Weak page'], ['mutashabih', 'Mutashabih'], ['tajweed', 'Tajweed point']]) kind.append(new Option(t, v));
      const ref = Object.assign(el('input', 'hz-in'), { placeholder: 'p:585 or 87:6 ↔ 88:1' }); ref.setAttribute('aria-label', 'Page or ayahs');
      kind.style.width = 'auto'; ref.style.flex = '1';
      const add = el('button', 'hz-btn small', 'Add'); add.type = 'submit';
      f.append(kind, ref, add);
      f.addEventListener('submit', async (e) => { e.preventDefault(); if (!ref.value.trim()) return; await call(`/learner/${encodeURIComponent(r.learner)}/list`, { method: 'POST', body: { kind: kind.value, ref: ref.value.trim() } }); openCard(r.learner); });
      box.append(f);
    }
    // notes
    if (r.notes.length) {
      box.append(el('h4', null, 'Notes'));
      const nl = el('ul', 'hz-list');
      for (const n of r.notes.slice(0, 5)) nl.append(el('li', null, `${fmtDate(n.created)} · ${n.visibility === 'learner' ? 'to the student' : n.visibility === 'parent' ? 'to the parent' : 'staff only'}: ${n.body}`));
      box.append(nl);
    }
    // recent lessons
    box.append(el('h4', null, 'Recent lessons'));
    const ll = el('ul', 'hz-list');
    for (const l of r.lessons.slice(0, 8)) {
      const what = l.part === 'placement' ? String(l.note ?? '').split(' · ').filter((x) => !/^credited/.test(x)).join(' · ') : label(fromTo(l.range_from, l.range_to));
      const how = l.confirmed_by === 'sheikh' && l.verdict === 'confirmed' ? 'Heard by the Sheikh' : l.heard_by && l.heard_by !== 'ai' ? (l.verdict === 'sent_back' ? `sent back by ${l.heard_by}` : `heard by ${l.heard_by === 'sheikh' ? 'the Sheikh' : l.heard_by}`) : VERDICT[l.verdict] ?? l.verdict ?? '';
      ll.append(el('li', null, `${fmtDate(l.day)} · ${PART[l.part] ?? l.part} · ${what} · ${how}`));
    }
    if (!r.lessons.length) ll.append(el('li', 'hz-muted', 'No lessons yet.'));
    box.append(ll);
    // exams and certificates
    box.append(el('h4', null, 'Exams and certificates'));
    const el2 = el('ul', 'hz-list');
    for (const e of r.exams) { const li = el('li'); li.append(el('span', null, `${e.scope} · attempt ${e.attempt}${e.mode === 'sheikh' ? ' · with the Sheikh' : ''} · ${e.status === 'graded' ? `${e.total} ${e.band}` : e.status}`), Object.assign(el('a', 'hz-btn small', e.status === 'graded' ? 'View' : 'Open'), { href: examUrl(e.id) })); el2.append(li); }
    for (const c of r.certificates) { const li = el('li'); li.append(el('span', null, `${c.title.replace("Ta'aleem Hifz Assessment Certificate: ", '')} · ${c.band} · ${c.code}${c.revoked ? ' · revoked' : ''}`), Object.assign(el('a', 'hz-btn small', 'Certificate'), { href: `${document.body.dataset.base || "/"}certificate/#${c.code}`, target: '_blank' })); el2.append(li); }
    if (teach) for (const j of r.examReady.filter((j) => !r.exams.some((e) => e.scope === `Juz ${j}` && e.status !== 'graded') && !r.certificates.some((c) => c.title.includes(`Juz ${j} `) && !c.revoked))) { const li = el('li'); li.append(el('span', null, `${juzTitle(j)}: all confirmed`), btn('hz-btn small primary', 'Book exam', () => bookExam(j))); el2.append(li); }
    if (!el2.childElementCount) el2.append(el('li', 'hz-muted', `The ${r.juzTitle} exam opens when the whole juz is confirmed.`));
    box.append(el2);
  }

  // ── dialogs ──
  function dialog(title, build, submit, okText = 'Save') {
    const d = el('dialog', 'hz hz-dialog'), f = el('form', 'hz-dlg');
    f.append(el('h2', null, title));
    build(f);
    const msg = el('p', 'hz-msg'); msg.setAttribute('role', 'status');
    const row = el('div', 'hz-row'), ok = el('button', 'hz-btn primary', okText); ok.type = 'submit';
    row.append(btn('hz-btn', 'Cancel', () => d.close()), ok);
    f.append(msg, row); d.append(f);
    f.addEventListener('submit', async (e) => { e.preventDefault(); ok.disabled = true; const r = await submit(f); ok.disabled = false; if (r?.ok) { d.close(); load(); } else { msg.className = 'hz-msg err'; msg.textContent = r?.message ?? 'That did not work.'; } });
    d.addEventListener('close', () => d.remove());
    document.body.append(d); d.showModal();
    return d;
  }
  const field = (f, text, input, name) => { const l = el('label', 'hz-field', text); input.name = name; input.classList.add('hz-in'); l.append(input); f.append(l); return input; };
  const select = (opts, v) => { const s = el('select'); for (const [k, t] of opts) s.append(new Option(t, k)); if (v != null) s.value = String(v); return s; };
  function planFields(f, p = {}) {
    const g = el('div', 'hz-grid2'); f.append(g);
    field(g, 'Band (new lesson)', select(Object.entries(BANDS).map(([k, b]) => [k, `${b.name} (${b.who})`]), p.band ?? 'b5'), 'band');
    field(g, 'Lines a day (the Ustadh\'s own number, optional)', Object.assign(el('input'), { type: 'number', min: 0.5, max: 60, step: 0.5, value: p.lines ?? '' }), 'lines');
    field(g, 'Start', select(Object.entries(START_VARIANTS).map(([k, t]) => [k, t.split(' (')[0].split(',')[0]]), p.start ?? 'juz30'), 'start');
    field(g, 'From ayah (for "From an ayah"; with Juz 30 first, where the order begins), e.g. 2:1', Object.assign(el('input'), { value: p.from ? `${p.from.s}:${p.from.a}` : '' }), 'from');
    field(g, 'Days a week', select([1, 2, 3, 4, 5, 6, 7].map((n) => [n, String(n)]), p.daysPerWeek ?? 5), 'daysPerWeek');
    field(g, 'Recent revision: last lessons', select([0, 1, 2, 3, 4].map((n) => [n, String(n)]), p.sabqiLessons ?? 2), 'sabqiLessons');
    field(g, 'Old revision cycle (days)', Object.assign(el('input'), { type: 'number', min: 7, max: 120, value: p.cycleDays ?? 30 }), 'cycleDays');
    field(g, 'Old revision at least (lines a session)', Object.assign(el('input'), { type: 'number', min: 0, max: 300, value: p.manzilMinLines ?? 0 }), 'manzilMinLines');
  }
  function planOf(f) {
    const v = (n) => f.elements[n]?.value;
    const from = /^(\d{1,3}):(\d{1,3})$/.exec(String(v('from') || '').trim());
    return { band: v('band'), lines: v('lines') === '' ? null : Number(v('lines')), start: v('start'), from: from ? { s: Number(from[1]), a: Number(from[2]) } : null, daysPerWeek: Number(v('daysPerWeek')), sabqiLessons: Number(v('sabqiLessons')), cycleDays: Number(v('cycleDays')), manzilMinLines: Number(v('manzilMinLines')) };
  }
  function placement() {
    const c = S.card, learner = c?.learner ?? S.sel;
    dialog(`Placement · ${c?.name ?? ''}`, (f) => {
      f.append(el('p', 'hz-muted', 'After hearing them read from the mushaf, the tajweed basics, and what they already hold (from An-Nas back).'));
      field(f, 'Reads soundly enough to begin hifz?', select([['yes', 'Yes: begin hifz'], ['no', 'Not yet: the prep track (Alif Ba, harakat, Learn with the Sheikh)']], 'yes'), 'gate');
      planFields(f, c?.plan ?? {});
      const cj = el('fieldset', 'hz-checks'); cj.append(el('legend', 'hz-field', 'Whole ajza they already hold (heard by you now)'));
      for (const j of [30, 29, 28, 1, 2]) { const l = el('label'); l.append(Object.assign(el('input'), { type: 'checkbox', name: 'cj', value: j }), document.createTextNode(`Juz ${j}`)); cj.append(l); }
      f.append(cj);
      field(f, 'Other passages they hold, one per line (e.g. 114:1-105:5, or 1:1-1:7)', Object.assign(el('textarea'), { rows: 3 }), 'credited');
      field(f, 'Note', Object.assign(el('input'), { placeholder: 'e.g. Rushes the madd; strong in Juz 30' }), 'note');
    }, async (f) => {
      const credited = String(f.elements.credited.value).split(/\n|,/).map((x) => /^\s*(\d{1,3}):(\d{1,3})\s*-\s*(\d{1,3}):(\d{1,3})\s*$/.exec(x)).filter(Boolean)
        .map((m) => { const a = { s: +m[1], a: +m[2] }, b = { s: +m[3], a: +m[4] }; const [x, y] = a.s < b.s || (a.s === b.s && a.a <= b.a) ? [a, b] : [{ s: b.s, a: 1 }, { s: a.s, a: 999 }]; return { s1: x.s, a1: x.a, s2: y.s, a2: y.a }; });
      // "114:1-105:5" (backwards, as held from An-Nas) means the surahs from 105 to 114
      const fix = credited.map((r) => (r.a2 === 999 ? { ...r, a2: surahs[r.s2 - 1]?.ayahs ?? 1 } : r));
      return call(`/learner/${encodeURIComponent(learner)}/placement`, { method: 'POST', body: { gate: f.elements.gate.value, plan: planOf(f), creditedJuz: [...f.querySelectorAll('input[name=cj]:checked')].map((x) => Number(x.value)), credited: fix, note: f.elements.note.value, day: localDay() } });
    }, 'Save placement');
  }
  function planEditor() {
    const c = S.card;
    dialog(`Plan · ${c.name}`, (f) => {
      planFields(f, c.plan);
      const b = el('div', 'hz-checks');
      for (const [n, t, on] of [['bs', 'Weak recent revision halves the next new lesson', c.plan.brakes.sabqi], ['bm', 'Two weak old revisions in a week pause new lessons (dohr)', c.plan.brakes.manzil], ['paused', 'Pause new lessons now', c.plan.paused]]) { const l = el('label'); l.append(Object.assign(el('input'), { type: 'checkbox', name: n, checked: !!on }), document.createTextNode(t)); b.append(l); }
      f.append(b);
      field(f, 'Why (kept with this version of the plan)', Object.assign(el('input'), { required: true }), 'reason');
      if (c.versions?.length) { const v = el('p', 'hz-muted hz-small', `Earlier versions: ${c.versions.slice(0, 4).map((x) => `${fmtDate(x.created)} ${x.set_by}${x.reason ? ` (${x.reason})` : ''}`).join(' · ')}`); f.append(v); }
    }, (f) => call(`/learner/${encodeURIComponent(c.learner)}/plan`, { method: 'POST', body: { plan: { ...planOf(f), brakes: { sabqi: f.elements.bs.checked, manzil: f.elements.bm.checked }, paused: f.elements.paused.checked }, reason: f.elements.reason.value } }));
  }
  async function bookExam(j) {
    const c = S.card;
    const r = await call(`/learner/${encodeURIComponent(c.learner)}/exam`, { method: 'POST', body: { juz: j } });
    if (r.ok) location.hash = `exam=${r.id}`;
    else alert(r.message);
  }
  function addStudent() {
    dialog(`Add a student to ${S.halqa.name}`, (f) => {
      // an adults' halqa takes adult accounts; a children's halqa takes children, and an adult if the head wants
      if (S.halqa.audience === 'children') field(f, 'Account', select([['child', "Child (the children's classroom)"], ['adult', 'Adult (the Quran Library)']], 'child'), 'kind');
      field(f, `Their Ta'aleem username (${S.halqa.audience === 'adults' ? 'adult account' : 'or type c:name or a:name'})`, Object.assign(el('input'), { required: true, autocomplete: 'off' }), 'username');
      field(f, 'Name on the roster and certificates (as the parent chose; first name and last initial by default)', Object.assign(el('input'), { required: true, placeholder: 'e.g. Amina K.' }), 'name');
      field(f, 'Age', select(Object.entries(AGE), S.halqa.audience === 'adults' ? 'adult' : '10-11'), 'age');
      if (S.halqa.audience === 'children') field(f, 'Parent who gave consent (their Ta\'aleem username), if given', Object.assign(el('input'), { autocomplete: 'off' }), 'parent');
    }, async (f) => {
      const kind = S.halqa.audience === 'adults' ? 'adult' : f.elements.kind.value;
      const r = await call(`/halqa/${S.halqa.id}/member`, { method: 'POST', body: { username: f.elements.username.value, kind, name: f.elements.name.value, age: kind === 'adult' ? 'adult' : f.elements.age.value } });
      if (r.ok && r.learner?.startsWith('c:') && f.elements.parent?.value.trim()) return call(`/halqa/${S.halqa.id}/consent`, { method: 'POST', body: { learner: r.learner, parent: f.elements.parent.value.trim() } });
      return r;
    }, 'Add');
  }
  function newHalqa() {
    const me = staffMe();
    dialog('New halqa', (f) => {
      field(f, 'Name', Object.assign(el('input'), { required: true, placeholder: 'e.g. Halqa Al-Fajr' }), 'name');
      const g = el('div', 'hz-grid2'); f.append(g);
      field(g, 'Who', select([['children', 'Children'], ['adults', 'Adults']]), 'audience');
      field(g, 'Brothers or sisters', select([['m', 'Brothers'], ['f', 'Sisters'], ['mixed', 'Mixed (young children)']]), 'gender');
      field(g, 'Its Ustadh (Staff-tab username)', Object.assign(el('input'), { required: true, value: me.username }), 'ustadh');
      field(g, 'Where (masjid or school)', Object.assign(el('input'), { placeholder: 'e.g. Weekend school' }), 'org');
    }, async (f) => {
      const r = await call('/halqa', { method: 'POST', body: { name: f.elements.name.value, audience: f.elements.audience.value, gender: f.elements.gender.value, ustadh: f.elements.ustadh.value.trim().toLowerCase(), org: f.elements.org.value } });
      if (r.ok) store.set('hifz-halqa', r.id);
      return r;
    }, 'Create');
  }

  draw();
  return { refresh: () => load(), signedIn: () => !!staffMe() };
}
