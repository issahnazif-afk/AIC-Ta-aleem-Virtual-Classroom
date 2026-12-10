// The exam panel (/teach/#exam=<id>): an examiner marks a juz exam in person, on a phone or tablet.
//   Open draws the three questions on the Worker (never here). Each question shows its words; the examiner taps a
//   word (where) and a mark (what). A lahn khafi mark asks which tajweed rule, and is counted once per question and
//   rule. The score and band come back from the Worker after every mark: the grade of record is examScore of the
//   taps with the rubric in D1, never a number from this page. Moving to a question releases it to the student.
//   Finish grades it; a pass is then signed and issued as a certificate.
// Nothing is recorded: no audio leaves the device, and the Sheikh does not listen in this exam.
// An exam the Sheikh ran (mode 'sheikh', in a Sheikh halqa) opens here already graded from his taps: the Ustadh can
// hear the student first, then sign. The certificate is always a human's signature, never the Sheikh's.
import { hifzCall } from './api.mjs';
import { rangeLabel } from './today.mjs';
import { CATEGORIES } from '../session.mjs';
import { getJson } from '../client.mjs';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const btn = (cls, text, on) => { const b = el('button', cls, text); b.type = 'button'; if (on) b.addEventListener('click', on); return b; };
const SHORT = { tanbih: 'Tanbih', fath: 'Fath', hesitation: 'Hesitation', skip: 'Skipped ayah', lahnJali: 'Lahn jali', lahnKhafi: 'Lahn khafi', waqf: 'Waqf / ibtida', adaa: 'Adaa' };
const RULE = { ghunna: 'Ghunna', madd: 'Madd', ikhfa: "Ikhfa'", idgham: 'Idgham', iqlab: 'Iqlab', qalqala: 'Qalqala', tafkhim: 'Tafkhim / tarqiq', other: 'Other' };
const SECTION = { hifz: 'Hifz', tajweed: 'Tajweed', adaa: 'Adaa' };
const pad = (n) => String(n).padStart(3, '0');

export function mountExamPanel(root, { id, token, surahs = [], onClose }) {
  const S = { exam: null, taps: [], score: null, rubric: null, q: 1, pos: null, words: {}, busy: false, rule: false, t0: Date.now(), msg: '' };
  root.classList.add('hz', 'hz-exam');
  const call = (path, opts = {}) => hifzCall(path, { token, ...opts });

  async function load() {
    root.replaceChildren(el('p', 'hz-msg', 'Loading the exam…'));
    const r = await call(`/exam/${encodeURIComponent(id)}`);
    if (!r.ok) { const b = el('div', 'hz-exam-body'); b.append(el('p', 'hz-msg err', r.message)); root.replaceChildren(bar(), b); return; }
    take(r);
    if (S.exam.status === 'open') S.q = Math.max(1, Math.min(S.exam.questions.length, S.exam.released || 1));
    await words();
    draw();
    if (S.exam.status === 'open' && S.exam.released < S.q) release(S.q);
  }
  function take(r) { S.exam = r.exam; S.taps = r.taps; S.score = r.score; S.rubric = r.rubric; }
  async function words() {
    for (const q of S.exam.questions ?? []) {
      if (S.words[q.q]) continue;
      const out = [];
      for (let s = q.s1; s <= q.s2; s++) {
        const j = await getJson(`surah/${pad(s)}.json`);
        for (const a of j.ayahs) {
          if ((s === q.s1 && a.a < q.a1) || (s === q.s2 && a.a > q.a2)) continue;
          String(a.ar).split(/\s+/).filter(Boolean).forEach((w, i) => out.push({ pos: `${s}:${a.a}:${i + 1}`, w }));
          out.push({ end: a.a });
        }
      }
      S.words[q.q] = out;
    }
  }
  async function release(q) { const r = await call(`/exam/${id}/release`, { method: 'POST', body: { q } }); if (r.ok) S.exam.released = r.released; }

  function bar() {
    const e = S.exam, b = el('header', 'hz-exam-bar'), t = el('div');
    t.append(el('p', 'hz-kicker', e ? `${e.scope.toUpperCase()} EXAM · ATTEMPT ${e.attempt} · ${e.mode === 'in-person' ? 'IN PERSON' : e.mode === 'sheikh' ? 'WITH THE SHEIKH' : String(e.mode || '').toUpperCase()}` : 'EXAM'));
    const h = el('h1', null, e?.name ?? ''); if (e?.examiners?.length) h.append(document.createTextNode(' '), el('small', null, `· ${e.examiners.join(' and ')}`));
    t.append(h);
    const right = el('div', 'hz-qtabs');
    if (e?.questions) for (const q of e.questions) {
      const k = btn(S.taps.some((x) => x.q === q.q) && q.q < S.q ? 'done' : '', String(q.q), () => go(q.q));
      k.setAttribute('aria-label', `Question ${q.q}`); if (q.q === S.q) k.setAttribute('aria-current', 'true');
      right.append(k);
    }
    const close = btn('', '×', onClose); close.setAttribute('aria-label', 'Close the exam'); right.append(close);
    b.append(t, right);
    return b;
  }
  async function go(q) {
    S.q = q; S.pos = null; S.rule = false;
    draw();
    if (S.exam.status === 'open' && S.exam.released < q) await release(q);
  }

  function draw() {
    const e = S.exam, body = el('div', 'hz-exam-body');
    if (e.status === 'scheduled') {
      const c = el('section', 'hz-qcard');
      c.append(el('h2', null, `${e.scope} exam for ${e.name}`),
        el('p', 'hz-muted', 'Opening draws three questions across the juz, each about half a page, from the start of a page or a surah. The student sees each question only when you move to it.'),
        btn('hz-btn primary', 'Open the exam', async () => { const r = await call(`/exam/${id}/open`, { method: 'POST', body: {} }); if (!r.ok) return say(r.message); take(r); S.q = 1; await words(); draw(); release(1); }));
      body.append(c, room());
      root.replaceChildren(bar(), body);
      return;
    }
    const q = e.questions.find((x) => x.q === S.q) ?? e.questions[0];
    const open = e.status === 'open';
    // the question
    const c = el('section', 'hz-qcard');
    const h = el('div', 'hz-qcard-h');
    h.append(el('h2', null, `Question ${q.q} · begin from ${surahs[q.s1 - 1]?.en ?? `Surah ${q.s1}`} ${q.a1}`), el('span', null, `${rangeLabel(q, surahs)} · about ${Math.round(q.lines * 2) / 2} lines`));
    c.append(h);
    const ws = el('div', 'hz-words'); ws.lang = 'ar'; ws.dir = 'rtl';
    const marked = new Set(S.taps.filter((t) => t.q === q.q && t.pos).map((t) => t.pos));
    for (const w of S.words[q.q] ?? []) {
      if (w.end) { ws.append(el('span', 'end', w.end.toLocaleString('ar-EG')), document.createTextNode(' ')); continue; }
      const b = btn(marked.has(w.pos) ? 'marked' : '', w.w, () => { S.pos = S.pos === w.pos ? null : w.pos; draw(); });
      b.setAttribute('aria-pressed', String(S.pos === w.pos));
      ws.append(b, document.createTextNode(' '));
    }
    c.append(ws);
    c.append(el('p', 'hz-muted hz-small', open ? (S.pos ? `Marking at word ${S.pos}. Tap the word again to clear.` : 'Tap a word to say where, then a mark. A mark with no word counts for the question.') : 'Graded: the marks below are the record.'));
    body.append(c);
    // the marks
    if (open) {
      const counts = {};
      for (const t of S.taps) if (t.q === q.q) counts[t.kind] = (counts[t.kind] ?? 0) + 1;
      const m = el('div', 'hz-marks');
      for (const k of S.rubric.kinds.filter((k) => SHORT[k])) {
        const b = btn('', '', () => (S.rubric.perRule.includes(k) ? pickRule(k) : tap(k)));
        b.append(document.createTextNode(SHORT[k]), document.createTextNode(' '), el('b', null, String(counts[k] ?? 0)));
        b.title = CATEGORIES[k] ?? k; b.setAttribute('aria-label', `${CATEGORIES[k] ?? k}: ${counts[k] ?? 0} in this question`);
        m.append(b);
      }
      body.append(m);
      if (S.rule) {
        const r = el('div', 'hz-rules'); r.setAttribute('role', 'group'); r.setAttribute('aria-label', 'Which tajweed rule?');
        r.append(el('p', null, 'Lahn khafi: which rule? (counted once per rule in a question)'));
        for (const k of S.rubric.rules) r.append(btn('hz-chip', RULE[k] ?? k, () => { S.rule = false; tap(S.ruleKind, k); }));
        r.append(btn('hz-btn small link', 'Cancel', () => { S.rule = false; draw(); }));
        body.append(r);
      }
      const row = el('div', 'hz-exam-row');
      row.append(btn('hz-btn', 'Undo last', untap));
      const last = q.q === e.questions.length;
      row.append(last ? btn('hz-btn accent', 'End the exam and grade', grade) : btn('hz-btn accent', `End question → ${q.q + 1}`, () => go(q.q + 1)));
      body.append(row);
    }
    if (S.msg) body.append(el('p', 'hz-msg err', S.msg));
    body.append(scoreBox(), premark(), room());
    root.replaceChildren(bar(), body);
  }
  function pickRule(k) { S.rule = true; S.ruleKind = k; draw(); }
  function say(m) { S.msg = m; draw(); S.msg = ''; }
  async function tap(kind, rule) {
    if (S.busy) return; S.busy = true;
    const r = await call(`/exam/${id}/tap`, { method: 'POST', body: { q: S.q, kind, pos: S.pos ?? '', rule, t_ms: Date.now() - S.t0 } });
    S.busy = false;
    if (!r.ok) return say(r.message);
    S.taps = r.taps; S.score = r.score; S.pos = null; draw();
  }
  async function untap() {
    const r = await call(`/exam/${id}/untap`, { method: 'POST', body: {} });
    if (!r.ok) return say(r.message);
    S.taps = r.taps; S.score = r.score; draw();
  }
  async function grade() {
    if (!confirm(`End the exam and grade it now? The grade is ${S.score.total} (${S.score.band}) from your marks, and it cannot be changed after.`)) return;
    const r = await call(`/exam/${id}/grade`, { method: 'POST', body: {} });
    if (!r.ok) return say(r.message);
    load();
  }
  function scoreBox() {
    const e = S.exam, s = e.status === 'graded' ? { total: e.total, band: e.band, sections: e.sections, passed: S.score?.passed } : S.score;
    const box = el('section', 'hz-score');
    box.append(el('p', 'hz-kicker', e.status === 'graded' ? 'Grade of record' : 'Grade of record · live from your marks'));
    const big = el('div', 'big', String(s.total)); big.setAttribute('aria-live', 'polite');
    const max = Object.values(S.rubric.sections).reduce((a, b) => a + b, 0);
    big.append(el('span', 'hz-muted', ` / ${max}`));
    box.append(big, el('div', 'band', s.band));
    const rows = el('div', 'rows');
    for (const [k, mx] of Object.entries(S.rubric.sections)) { const d = el('div'); d.append(el('span', null, SECTION[k] ?? k), el('b', null, `${s.sections?.[k] ?? '–'} / ${mx}`)); rows.append(d); }
    box.append(rows);
    if (e.status === 'graded') {
      if (e.certificate) {
        const p = el('p', 'hz-small'); p.style.marginTop = '12px';
        p.append(document.createTextNode(`Certificate ${e.certificate.code}${e.certificate.revoked ? ' (revoked)' : ''} · `), Object.assign(el('a', null, 'Open the certificate'), { href: `${document.body.dataset.base || "/"}certificate/#${e.certificate.code}`, target: '_blank' }));
        box.append(p);
      } else if (s.passed) {
        const f = el('form', 'hz-vis'); f.style.marginTop = '14px';
        const name = Object.assign(el('input', 'hz-in'), { value: e.name, required: true }); name.setAttribute('aria-label', 'Name on the certificate'); name.style.flex = '1';
        const go = el('button', 'hz-btn accent', 'Sign and issue'); go.type = 'submit';
        f.append(name, go);
        f.addEventListener('submit', async (ev) => { ev.preventDefault(); go.disabled = true; const r = await call(`/exam/${id}/certify`, { method: 'POST', body: { name: name.value } }); go.disabled = false; if (!r.ok) return say(r.message); load(); });
        box.append(el('p', 'hz-muted hz-small', e.mode === 'sheikh' ? 'Passed with the Sheikh. The certificate needs your signature: hear the student if you wish, check the name, then sign and issue it.' : 'A pass. Check the name as it should appear, then sign and issue the certificate.'), f);
      } else box.append(el('p', 'hz-muted hz-small', 'Not a pass this time. The pages where marks fell are on the weak list; the exam can be taken again after the waiting days.'));
    }
    return box;
  }
  function premark() {
    const b = el('section', 'hz-premark'), pm = S.exam.premark;
    b.append(el('p', 'hz-kicker', "The Sheikh's pre-mark · advice only"));
    const sheikh = S.exam.mode === 'sheikh';
    b.append(el('p', null, pm?.text ?? 'No pre-mark for this exam. In person the Sheikh does not listen; your marks alone make the grade.'));
    b.append(el('small', null, sheikh ? 'The Sheikh ran this exam: his tally became the marks above, scored with the rubric. It needs your signature.' : 'Never part of the grade of record.'));
    return b;
  }
  function room() {
    const r = el('section', 'hz-room');
    if (S.exam?.mode === 'sheikh') { r.append(el('b', null, 'Exam room'), el('br'), document.createTextNode('Recited to the Sheikh on the student\'s own device, from memory, one question at a time. Nothing is recorded, and no audio leaves the device.')); return r; }
    r.append(el('b', null, 'Exam room'), el('br'), document.createTextNode('In person. The student recites from memory, without the mushaf; you follow on this screen. Nothing is recorded, and no audio leaves this device. '),
      document.createTextNode(S.exam?.status === 'open' ? `The student sees question ${S.exam.released || 1} of ${S.exam.questions.length} so far.` : ''));
    return r;
  }

  load();
  return { reload: load };
}
