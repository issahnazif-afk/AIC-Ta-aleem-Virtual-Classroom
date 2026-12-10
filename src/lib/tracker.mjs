// Qāf tracker: follows a reader through a known text using the Qāf model's letter probabilities.
//
// Every update it re-aligns the most recent few seconds of audio frames against a window of the text around
// where the reader is (a semi-global CTC alignment: the reader may be anywhere in the window). Because the whole
// recent stretch is re-aligned each time, an early mistake by the tracker is corrected a moment later instead
// of sending it off course. Things a real reader does are allowed for:
//   pauses and held vowels (blank frames), starting further on, going back to repeat words, and saying
//   something that is not in the text at all (a "filler" path: coughs, a wrong word, the teacher talking).
// Pure JavaScript, no imports: used by the app (in a Web Worker) and by the Node test harness.
//
//   const t = createTracker({ letters, blank, words: ['بسم', 'الله', …] })   plain words of the whole passage
//   t.push(logprobs, n)       n frames (25 a second), each C = letters.length + 1 values
//   t.update() → { pos, frac, word, events, back, wrong }
//      pos     the next word not yet read (everything before it is committed)
//      word    the word the reader is in right now, frac how far into it (0–1): the live cursor. It can be behind
//              pos (back: true) when the reader goes back to repeat words; nothing is committed while they do
//      events  [{ index, kind: 'read' | 'weak' | 'unclear' | 'missed', score, letter? }] words committed by this update
//              (letter: { at, heard } when one consonant was said as another: the word is then missed)
//              (missed: left out, or something else said in its place; unclear: run into a neighbour)
//      wrong   true once when the reader has been saying something that is not the text for a few words
//
// Words only move the page on when they were really said: each letter of the word is looked for at its clearest
// moment, the word the reader lands on must score well, and nothing else may be heard inside it (two or more clear
// letters that are not the word's own mean something else was said there: talk, noise, a wrong word or ayah). A
// wrong word or a wrong ayah therefore never turns the page green, and the live cursor waits at the reader's place
// while it is said; the words stay waiting until the reader recites them (or are marked missed if they go on past).
// Jumping three or more words ahead needs three words said in a row.
//   A word written with a leading ? is optional (the Bismillah before a surah): left out, it is passed over with
//   an 'optional' event, never a mistake, by either listener.
//   t.moveTo(i)               the page jumped (a new start point): follow from word i
//   t.advance(k)              the page moved on k words by itself (a hint, or a wrong word shown in red): listening for
//                             the next word starts afresh, so a second wrong word is caught too
//
// Harakat (the Sheikh listener, with the harakat model): createTracker({ …, harakat, hvocab }) gives each word's
// written marks, one string per plain letter (recite.mjs harakatOf), and write(at, lp, n, marks) the harakat model's
// full output for the same frames (hvocab: its letters, marks and blank). A word whose letters were all heard rightly
// is held, like a wrong letter, when one of its short vowels was clearly said as another: the word's frames fit the
// text with that vowel replaced much better than the text as written (each scored by aligning the whole word, letters
// and marks, to the harakat model's output). A word's last letter is never judged (a reader stopping there drops its
// vowel; it is scored said or not), nor sukun, tanwin, silent letters or the spoken opening letters.
// event letter: { at, heard: the letter with the vowel heard, want: the letter with the vowel written, haraka: true }

const lse = (x, y) => (x === -Infinity ? y : y === -Infinity ? x : Math.max(x, y) + Math.log1p(Math.exp(-Math.abs(x - y))));

export function createTracker({ letters, blank, words = [], harakat = null, hvocab = null, opts = {} }) {
  const o = {
    history: 150,        // frames re-aligned each time (6 s: a slow tarteel reader says three words in it)
    ahead: 60,           // words of text after the committed position that the reader may be in (more than two long
                         // ayahs, so a reader who leaves one out is still found: Yunus ayahs are 26–29 words)
    jumpProof: 15,       // the Sheikh listener: how much better a jump must explain the audio than reading on in order
    subSpan: 40,         // frames (1.6 s) per word left out in which those other letters are looked for
    subLetters: 2,       // other letters clearly heard where words were left out: they were replaced, not unheard
    gapRun: 4,          // words in a row not heard: left out (an ayah jumped), not run into their neighbours
    behind: 30,          // words before it: a reader going back to repeat words or a whole ayah
    filler: -2.2,        // per frame cost of "not in the text" (vs. the best letter)
    toFiller: -4, fromFiller: -2,
    jump: -0.6,          // per word, cost of starting away from the committed position
    weak: -1.6,          // average letter margin below which a word counts as weakly read
    bad: -3.2,           // ... and below which it was not really said (another word in its place)
    letterBad: -7.5,     // a consonant not heard at all where it belongs (the scale ends at -8; a blurred but said letter,
                         // in idgham or after a pause, measures -3 to -6.6 on real recitations)...
    rival: -0.5,         // ... and if another consonant was the model's first choice there, it is a wrong letter
    wrongAfter: 12,      // letters heard that are not the text (about two words) before the reader is told
    foreign: 2,          // other letters clearly heard while the path sat in a word (a different word said there): not said
    longWord: 40,        // frames (1.6 s): a word this long with one other letter in it is in doubt (see doubtful)
    lead: 20,            // frames (0.8 s): a pause this long before a word's own first letter ends what came before it
    endBlanks: 5,        // blank frames after a word's last letter that end it (200 ms): the end of an ayah
    listener: 'base',    // 'base': lenient, a word said wrongly or left out is marked and the reader goes on;
                         // 'sheikh': the Qāf Sheikh listener, word by word in order (see the end of update)
    hThr: 4,             // harakat: the word's frames fit another vowel this much better (log) than the written one
    hPad: 2,             // frames either side of the word's own frames that are aligned with it…
    hEdge: 0,            // … and frames more either side that may be (part of) the word or not
    hOther: -1,          // the cost (log, a frame) of a frame at the window's edges not being the word
    hWeak: true,         // also judge words heard only weakly (not those missed or unclear: the end of a passage)
    ...opts,
  };
  const C = letters.length + 1, space = letters.indexOf(' ');
  const idx = new Map(letters.map((c, i) => [c, i]));
  // The disconnected letters that open some surahs are said by their names: الر is "alif lām rā", not "alr". They are
  // listened for as said. (الم is left as written: the same letters spell the everyday word ألم, "did not…".)
  const SPOKEN = { 'الر': 'الفلامرا', 'المر': 'الفلامميمرا', 'المص': 'الفلامميمصاد', 'كهيعص': 'كافهايا عينصاد', 'طه': 'طاها', 'طسم': 'طاسينميم', 'طس': 'طاسين', 'يس': 'ياسين', 'حم': 'حاميم', 'عسق': 'عينسينقاف', 'ص': 'صاد', 'ق': 'قاف', 'ن': 'نون' };
  const toIds = (w) => { w = SPOKEN[w] ?? w; const a = [...w].map((c) => idx.get(c)).filter((x) => x !== undefined && x !== space); return a.length ? a : [idx.get('ا')]; };
  // What is written is not always what is said. opt: letters that may go unheard — the alif of ال when joined to
  // the word before (also after و ف ب ك), and its ل before a sun letter ("ar-raḥmān", "wan-nās"); the path may
  // pass them by, and they are not needed for a word to count as said. alt: a final ه (the page writes ة as ه) is
  // also accepted as ت, as it is said when joined to the next word ("al-jinnati wa…").
  const SOFT = new Set([...'اويء'].map((c) => idx.get(c)));
  const SUN = new Set([...'تثدذرزسشصضطظلن'].map((c) => idx.get(c)));
  const A = idx.get('ا'), L = idx.get('ل'), H = idx.get('ه'), T = idx.get('ت'), PRE = new Set([...'وفبك'].map((c) => idx.get(c)));
  const metaOf = (a) => {
    const opt = new Set(), alt = new Map();
    const k = a[0] === A && a[1] === L ? 0 : PRE.has(a[0]) && a[1] === A && a[2] === L ? 1 : -1;
    if (k >= 0 && a.length > k + 2) { opt.add(k); if (SUN.has(a[k + 2])) opt.add(k + 1); }
    if (a.length > 1 && a[a.length - 1] === H && T !== undefined) alt.set(a.length - 1, T);
    return { opt, alt };
  };
  words = words.slice();
  let ids = words.map(toIds), meta = ids.map(metaOf), opt = words.map((w) => w.startsWith('?'));
  if (!hvocab) harakat = null;
  let hk = harakat ? harakat.slice() : null;   // each word's written marks (see Harakat above), or null: not judged
  const HTOK = hvocab ? [...hvocab.letters, ...hvocab.marks] : [], HIDX = new Map(HTOK.map((c, i) => [c, i]));
  const HB = hvocab ? hvocab.blank : 0, HC = HB + 1, SHADDA = 'ّ', VCH = ['َ', 'ِ', 'ُ'];
  const need = (w) => Math.max(1, ids[w].length - meta[w].opt.size);
  const cover = (w, r) => Math.min(1, [...r.letters].filter((li) => !meta[w].opt.has(li)).length / need(w));

  const frames = [];       // rolling log-prob frames (Float32Array each)
  const vframes = [];      // the harakat model's output for the same frames (HC each), when it is given
  let dropped = 0;         // frames already removed from the front (frames[i] is absolute frame dropped + i)
  let anchor = 0;          // absolute frame just before the last committed word ended: the look-back starts here
  let pos = 0;             // committed: words before pos are done
  let started = false;     // a jump forward is only trusted when the reader first begins
  let live = { word: 0, frac: 0 };
  let offTold = false, wrongNow = false;   // the reader is saying something that is not the text
  let endSeen = -1;        // absolute frame of the reader's voice in the passage's last word (see the end of update)
  let skipTold = -1;       // the Sheikh listener: the word a jump past was last reported at (once per place)
  let wrongTold = -1;      // ... and the word last held as said wrongly: a reader is never held twice at one word
  let fresh = true, clipped = false;   // the first look after a (re)start: was the reader already speaking (the start cut off)?

  function push(lp, n, marks) { write(dropped + frames.length, lp, n, marks); }
  // write n frames starting at absolute frame `at`: frames already there are replaced (a later look at the audio,
  // having heard more after them, judges them better), new ones are added
  function write(at, lp, n, marks) {
    for (let t = 0; t < n; t++) {
      const k = at + t - dropped;
      if (k < 0) continue;
      const row = lp.slice(t * C, (t + 1) * C), vr = marks ? marks.slice(t * HC, (t + 1) * HC) : null;
      if (k < frames.length) { frames[k] = row; vframes[k] = vr; } else { while (frames.length < k) { frames.push(row); vframes.push(vr); } frames.push(row); vframes.push(vr); }
    }
    const keep = o.history * 3;
    if (frames.length > keep) { const k = frames.length - keep; frames.splice(0, k); vframes.splice(0, k); dropped += k; }
  }
  function moveTo(i) { endSeen = -1; skipTold = -1; wrongTold = -1; fresh = true; clipped = false; pos = Math.max(0, Math.min(words.length, i)); dropped += frames.length; frames.length = 0; vframes.length = 0; anchor = dropped; started = false; live = { word: pos, frac: 0 }; }

  // emissions of one frame: blank (blank or space) and the best free choice
  function emis(f) {
    const b = f[blank], s = space >= 0 ? f[space] : -Infinity;
    const eB = Math.max(b, s) + Math.log1p(Math.exp(-Math.abs(b - s)));
    let free = eB; for (let c = 0; c < C - 1; c++) if (c !== space && f[c] > free) free = f[c];
    return { eB, free };
  }

  function update() {
    const events = [];
    if (!frames.length || pos >= words.length) return { pos, word: live.word, frac: live.frac, events };
    const w0 = Math.max(0, pos - o.behind), w1 = Math.min(words.length, pos + o.ahead);
    const base = Math.max(frames.length - o.history, anchor - dropped, 0), F = frames.length - base;
    if (F < 3) return { pos, word: live.word, frac: live.frac, events };
    // the microphone opened while the reader was already speaking: the first word is cut, not left out
    if (fresh && F >= 4) { fresh = false; clipped = [0, 1, 2, 3].some((k) => frames[base + k][blank] < -0.7); }
    // The alignment of the recent frames against words w0..w1-1 of the text: the best path through them, and its score.
    // (also run a second time over a narrower window, to check a jump: see the Sheikh listener below)
    function align(w0, w1) {
      // states: 0 = filler; then per word: [letter, blank] × letters (blank after each letter)
      const tok = [0], wOf = [-1], liOf = [-1], nOf = [0], altS = [-1], optS = [false], entryS = [false], first = [], last = [];
      for (let w = w0; w < w1; w++) {
        first[w] = tok.length;
        let allOpt = true;   // every letter so far may go unheard: the word can be entered here
        ids[w].forEach((id, li) => {
          tok.push(id, -1); wOf.push(w, w); liOf.push(li, li); nOf.push(ids[w].length, ids[w].length);
          altS.push(meta[w].alt.get(li) ?? -1, -1); optS.push(meta[w].opt.has(li), false); entryS.push(allOpt, false);
          allOpt = allOpt && meta[w].opt.has(li);
        });
        last[w] = tok.length - 2;
      }
      const em = (f, s) => (altS[s] >= 0 ? Math.max(f[tok[s]], f[altS[s]]) : f[tok[s]]);
      const S = tok.length;
      let d = new Float64Array(S).fill(-Infinity), nd = new Float64Array(S);
      const bp = new Int32Array(F * S);
      // start: anywhere in the window (a word's first letter), the filler, or the blank before the committed word
      const startCost = (w) => (w >= pos ? (w - pos) * (started ? 4 : 1) : (pos - w)) * o.jump;
      const reenter = (w) => o.fromFiller + (w >= pos ? Math.max(0, w - pos - 1) * 1.5 : (pos - w) * 0.5) * o.jump * 2;
      const e0 = emis(frames[base]);
      d[0] = o.toFiller + e0.free + o.filler;
      for (let w = w0; w < w1; w++) for (let s = first[w]; s <= last[w] && entryS[s]; s += 2) d[s] = startCost(w) + em(frames[base], s) - e0.free;
      if (pos > w0) { const s = last[pos - 1] + 1; d[s] = Math.max(d[s], e0.eB - e0.free); }
      for (let t = 1; t < F; t++) {
        const f = frames[base + t], { eB, free } = emis(f);
        for (let s = 0; s < S; s++) {
          let best = d[s], arg = s;
          if (s === 0) {                                   // filler: from itself, or out of any state
            for (let r = 1; r < S; r++) if (d[r] + o.toFiller > best) { best = d[r] + o.toFiller; arg = r; }
            nd[0] = best + free + o.filler - free; bp[t * S] = arg; continue;
          }
          if (s >= 2 && d[s - 1] > best) { best = d[s - 1]; arg = s - 1; }                       // advance
          if (tok[s] >= 0 && s >= 3 && tok[s - 2] >= 0 && tok[s - 2] !== tok[s] && d[s - 2] > best) { best = d[s - 2]; arg = s - 2; }  // skip a blank
          // pass by letters that may go unheard: from the letter (or its blank) before them
          if (tok[s] >= 0 && liOf[s] > 0) for (let j = s - 2; j >= 3 && optS[j] && liOf[j] > 0; j -= 2) {
            if (d[j - 2] > best) { best = d[j - 2]; arg = j - 2; }
            if (d[j - 1] > best) { best = d[j - 1]; arg = j - 1; }
          }
          if (tok[s] >= 0 && entryS[s]) {
            const w = wOf[s];
            if (w > w0) {                                  // from the end of the previous word (letter or its blank)
              const a = last[w - 1];
              if (d[a] > best) { best = d[a]; arg = a; }
              if (d[a + 1] > best) { best = d[a + 1]; arg = a + 1; }
            }
            const v = d[0] + reenter(w);
            if (v > best) { best = v; arg = 0; }
          }
          nd[s] = best + (tok[s] >= 0 ? em(f, s) : eB) - free; bp[t * S + s] = arg;
        }
        [d, nd] = [nd, d];
      }
      // where is the reader now: the best final state
      let end = 0; for (let s = 1; s < S; s++) if (d[s] > d[end]) end = s;
      // trace back: which frames went to which word, and how well
      const path = new Int32Array(F); path[F - 1] = end;
      for (let t = F - 1; t > 0; t--) path[t - 1] = bp[t * S + path[t]];
      return { tok, wOf, liOf, nOf, altS, first, last, S, em, path, end, score: d[end] };
    }
    const { tok, wOf, liOf, nOf, altS, first, last, S, em, path, end, score } = align(w0, w1);
    const seen = new Map();    // word → { score, frames, letters: Set, lastT }
    const fillerBefore = new Map();   // word → filler frames just before the path reached it
    const ownLetter = (w, c) => ids[w].includes(c) || [...meta[w].alt.values()].includes(c) || (ids[w - 1] || []).at(-1) === c || (ids[w + 1] || [])[0] === c;
    let blanksAtEnd = 0, fill = 0, fillVoiced = 0;
    for (let t = 0; t < F; t++) {
      const s = path[t]; if (s === 0) { fill++; if (frames[base + t][blank] < -0.7) fillVoiced++; continue; }
      if (fill) { const w = wOf[s]; fillerBefore.set(w, (fillerBefore.get(w) ?? 0) + fill); fill = 0; }
      const w = wOf[s]; let r = seen.get(w); if (!r) seen.set(w, (r = { score: 0, n: 0, letters: new Set(), lb: new Map(), span: new Map(), firstT: t, lastT: t, pk: [], prevPeak: -1 }));
      const f = frames[base + t], { eB, free } = emis(f);
      if (tok[s] >= 0) { r.score += em(f, s) - free; r.n++; r.letters.add(liOf[s]); const sp = r.span.get(liOf[s]); if (sp) sp[1] = t; else r.span.set(liOf[s], [t, t]); }
      // each letter's clearest moment anywhere while the reader was in this word (CTC may fold a letter into a
      // neighbour's frames, so it is looked for across the whole word, not only on its own frames)
      ids[w].forEach((id, li) => { const al = meta[w].alt.get(li); const m = (al === undefined ? f[id] : Math.max(f[id], f[al])) - free; if (m > (r.lb.get(li) ?? -Infinity)) r.lb.set(li, m); });
      r.lastT = t;
      // the letters the model clearly hears here (its first choice, over half sure), each once: the word's own (or
      // its neighbours', run into it), or other letters (long vowels and hamza seats aside: they come and go)
      { let bc = -1, bv = f[blank]; for (let c = 0; c < C - 1; c++) if (c !== space && f[c] > bv) { bv = f[c]; bc = c; }
        const peak = bc >= 0 && bv > -0.7 ? bc : -1;
        if (peak >= 0 && peak !== r.prevPeak && !SOFT.has(peak)) r.pk.push([t, ownLetter(w, peak)]);
        r.prevPeak = peak; }
    }
    for (let t = F - 1; t >= 0 && path[t] !== 0 && tok[path[t]] < 0; t--) blanksAtEnd++;

    // how well a word was said: each of its letters at its clearest moment (0 = the model's first choice), averaged
    // (the weakest letter is left out of longer words: a long vowel or a hamza is often folded into its neighbour)
    // Where a word really starts: its own first clearly heard letter, and the speech running straight into it. Letters
    // before a pause (0.8 s) ahead of it are the end of what was said before, not this word: the path often waits in a
    // word's first letter through a pause.
    const startOf = (w) => { const pk = seen.get(w)?.pk ?? []; let k = pk.findIndex((p) => p[1]); if (k < 0) return -Infinity; while (k > 0 && pk[k][0] - pk[k - 1][0] < o.lead) k--; return pk[k][0]; };
    const lsc = (w) => {
      const r = seen.get(w); if (!r?.n) return -10;
      const v = ids[w].map((_, i) => i).filter((i) => !meta[w].opt.has(i)).map((i) => Math.max(-8, r.lb.get(i) ?? -8)).sort((a, b) => a - b);
      if (v.length >= 3) v.shift();
      return v.reduce((a, b) => a + b, 0) / v.length;
    };
    // Letter by letter, in order. Look-alike words share most of their letters (خالدون / حاسدون, المغضوب /
    // المغلوب, قاهرون / كاهرون, المستقيم / المستقيل), and an average over the word hides the one letter that differs;
    // a letter looked for anywhere in the word is even "found" in another place (the ل of ال for a final ل). So each
    // consonant is looked for only where it belongs: between the letters before and after it on the path (the model
    // may fold a letter into its neighbour's frames), and a little into the next or previous word at the word's
    // ends, where a first or last letter is often run into its neighbour. The weakest consonant decides.
    // Long vowels and hamza seats (ا و ي ء) are left out, as a reciter often folds them into a neighbour, and so are
    // the letters that may go unheard (meta.opt).
    const EDGE = 2;   // frames (80 ms) past the word's own first or last letter
    const letterAt = (w, li, r) => {
      let a = null, b = null;
      for (let k = li - 1; k >= 0 && a === null; k--) if (r.span.has(k)) a = r.span.get(k)[0];
      for (let k = li + 1; k < ids[w].length && b === null; k++) if (r.span.has(k)) b = r.span.get(k)[1];
      if (r.span.has(li)) { const sp = r.span.get(li); a ??= sp[0] - EDGE; b ??= sp[1] + EDGE; }
      a ??= r.firstT - EDGE; b ??= r.lastT + EDGE;
      a = Math.max(a, -base, r.firstT - EDGE); b = Math.min(b, F - 1, r.lastT + EDGE);
      const id = ids[w][li], al = meta[w].alt.get(li);
      let m = -8;
      for (let t = a; t <= b; t++) { const f = frames[base + t]; const { free } = emis(f); m = Math.max(m, (al === undefined ? f[id] : Math.max(f[id], f[al])) - free); }
      return m;
    };
    // A letter that is only faint is not a mistake: a final م or ن held after a madd, or the first letter after a
    // pause, is often barely heard by the model. It is a mistake when another consonant is clearly heard in its
    // place: the model's first choice, where the path put this letter (ك where ق belongs, ح where خ belongs).
    // The letters either side of it in the word are not counted (the model may smear a neighbour across).
    const rivalAt = (w, li, r) => {
      const sp = r.span.get(li); if (!sp) return null;
      // (the word's own letters up to two places either side are not rivals either: in بسم the م is smeared over the ب
      // after a pause; a look-alike letter further away in the word, ل of ال for the ض of المغضوب, still counts)
      const id = ids[w][li], al = meta[w].alt.get(li), near = new Set([ids[w][li - 2], ids[w][li - 1], ids[w][li + 1], ids[w][li + 2]]);
      const own0 = startOf(w);   // (not the sounds held before the word's own first letter, across a pause)
      for (let t = Math.max(sp[0] - 1, -base, own0); t <= Math.min(sp[1] + 1, F - 1); t++) {
        const f = frames[base + t], { free } = emis(f);
        for (let c = 0; c < C - 1; c++) {
          if (c === space || c === id || c === al || near.has(c) || SOFT.has(c)) continue;
          if (f[c] - free >= o.rival) return { c: letters[c] };
        }
      }
      return null;
    };
    // the first letter said wrongly in a word: { at: its place in the word, heard: the letter heard instead }
    const wrongLetter = (w) => {
      const r = seen.get(w); if (!r?.n) return null;
      const last = ids[w].length - 1;
      for (let i = 0; i <= last; i++) {
        if (meta[w].opt.has(i) || SOFT.has(ids[w][i])) continue;
        const m = letterAt(w, i, r);
        if (m >= o.letterBad) continue;
        const rv = rivalAt(w, i, r);
        if (rv) return { at: i, heard: rv.c };
      }
      return null;
    };
    // CTC forward log-score of the harakat model's labels y over frames [a, b] (relative to base); the first e0 and
    // last e1 frames may instead be something else (each at its best class's log-probability plus hOther)
    const ctcScore = (a, b, y, e0 = 0, e1 = 0) => {
      const S = 2 * y.length + 1, lab = (j) => (j & 1 ? y[j >> 1] : HB);
      let p = new Float64Array(S).fill(-Infinity), q = new Float64Array(S);
      const other = (fr) => { let m = -Infinity; for (let c = 0; c < HC; c++) if (fr[c] > m) m = fr[c]; return m + o.hOther; };
      let g0 = e0 > 0 ? other(vframes[base + a]) : -Infinity, g1 = -Infinity;
      const f0 = vframes[base + a]; p[0] = f0[HB]; p[1] = f0[y[0]];
      for (let t = a + 1; t <= b; t++) {
        const fr = vframes[base + t];
        for (let j = 0; j < S; j++) {
          let v = p[j]; if (j > 0) v = lse(v, p[j - 1]);
          if (j > 1 && (j & 1) && y[j >> 1] !== y[(j >> 1) - 1]) v = lse(v, p[j - 2]);
          if (j <= 1 && t - a <= e0) v = lse(v, g0);   // the word starts after the edge
          q[j] = v + fr[lab(j)];
        }
        const ot = other(fr);
        g1 = b - t < e1 ? lse(g1, lse(p[S - 1], p[S - 2])) + ot : -Infinity;   // the word ended before the edge
        g0 = t - a < e0 ? g0 + ot : -Infinity;
        [p, q] = [q, p];
      }
      return lse(lse(p[S - 1], p[S - 2]), g1);
    };
    // the first short vowel said as another in a word whose letters were all heard (see Harakat at the top):
    // { at, heard, want, haraka: true } or null
    const harakaWrong = (w) => {
      const want = hk?.[w], r = seen.get(w), L = [...words[w].replace(/^\?/, '')];
      if (!want || !r?.n || SPOKEN[words[w]] || want.length !== L.length || L.some((c) => !HIDX.has(c))) { o.hDebug?.({ w, why: 'word' }); return null; }
      const a = Math.max(r.firstT - o.hPad - o.hEdge, -base), b = Math.min(r.lastT + o.hPad + o.hEdge, F - 1);
      const e0 = Math.max(0, r.firstT - o.hPad - a), e1 = Math.max(0, b - (r.lastT + o.hPad));
      for (let t = a; t <= b; t++) if (!vframes[base + t]) { o.hDebug?.({ w, why: 'frames', a, b, t }); return null; }
      const n = L.length, marks = want.map((m) => [...m].filter((c) => HIDX.has(c)));
      // the word's score with these marks: its last letter's vowel said or not (a reader may stop on it)
      const score = (ms) => {
        const y = []; ms.forEach((m, li) => { y.push(HIDX.get(L[li])); for (const c of m) y.push(HIDX.get(c)); });
        const end = ms[n - 1].filter((c) => c === SHADDA);
        if (end.length === ms[n - 1].length) return ctcScore(a, b, y, e0, e1);
        const y2 = y.slice(0, y.length - ms[n - 1].length).concat(end.map((c) => HIDX.get(c)));
        return lse(ctcScore(a, b, y, e0, e1), ctcScore(a, b, y2, e0, e1));
      };
      const sc0 = score(marks);
      for (let li = 0; li < n - 1; li++) {
        const v = VCH.findIndex((c) => marks[li].includes(c));
        if (v < 0) continue;
        let h = -1, hs = -Infinity;
        for (let j = 0; j < 3; j++) if (j !== v) { const ms = marks.map((m, k) => (k === li ? m.map((c) => (c === VCH[v] ? VCH[j] : c)) : m)), s2 = score(ms); if (s2 > hs) { hs = s2; h = j; } }
        o.hDebug?.({ w, li, want: v, margin: hs - sc0, win: [a, b] });
        if (hs - sc0 > o.hThr) return { at: li, heard: L[li] + VCH[h], want: L[li] + VCH[v], haraka: true };
      }
      return null;
    };
    // Random speech laid over a word: each of the word's letters can be found somewhere in a long enough stretch of
    // talk, so the letters alone are not proof. A word that was really said has (almost) no other letters in it: the
    // model hears only its own letters there (and those of the words either side, run into it). Two or more clear
    // letters that are not the word's own: something else was said in its place.
    const foreignIn = (w) => { const pk = seen.get(w)?.pk ?? [], a = startOf(w); return pk.filter((p) => !p[1] && p[0] >= a).length; };
    // a word said aloud has at least one of its own letters clearly heard (long vowels and hamza seats aside)
    const heardOwn = (w) => (seen.get(w)?.pk ?? []).some((p) => p[1]) || ids[w].every((c) => SOFT.has(c));
    const clean = (w) => foreignIn(w) < o.foreign;
    // One other letter in a long stretch is in doubt: on its own it does not move the page on, and if the reader then
    // clearly carries on, the word counts as unclear, never green (a slow reader is not marked wrong for it).
    const doubtful = (w) => { const r = seen.get(w); return !!r && foreignIn(w) >= 1 && r.lastT - Math.max(r.firstT, startOf(w)) + 1 >= o.longWord; };
    const said = (w) => { const r = seen.get(w); return r && r.n >= 2 && cover(w, r) >= 0.6 && lsc(w) >= o.weak && clean(w) && !doubtful(w) && heardOwn(w); };
    // The last word of the passage has no next word to confirm it, and some of its written letters are never heard
    // (the ل of ال before a sun letter: "aḍ-ḍāllīn"; a long madd held past the look-back). So once the reader has
    // paused in it, it is finished when fewer of its letters were heard, as long as those were heard well.
    const isLast = (w) => w === words.length - 1;
    const saidLast = (w) => { const r = seen.get(w); return isLast(w) && r && r.n >= 2 && cover(w, r) >= 0.4 && lsc(w) >= o.weak && clean(w) && heardOwn(w); };
    // letters of a word the path did not go through, looked for between the words around it (and a little into them)
    const gapScore = (w) => {
      // (frames are counted from the look-back start; with no word before it on the path, it may have been said
      // just before the look-back began, run into the word committed last, so a second before that is searched too)
      let a = -25, b = F - 1;
      for (let k = w - 1; k >= pos; k--) { const r = seen.get(k); if (r?.n) { a = r.lastT - 3; break; } }
      for (let k = w + 1; k < w1; k++) { const r = seen.get(k); if (r?.n) { b = Math.min(F - 1, r.firstT + 3); break; } }
      let best = ids[w].map(() => -8);
      for (let t = Math.max(a, -base); t <= b; t++) { const f = frames[base + t], { free } = emis(f); ids[w].forEach((id, li) => { const al = meta[w].alt.get(li); best[li] = Math.max(best[li], (al === undefined ? f[id] : Math.max(f[id], f[al])) - free); }); }
      best = best.filter((_, li) => !meta[w].opt.has(li));
      best.sort((x, y) => x - y); if (best.length >= 3) best.shift();
      return best.reduce((x, y) => x + y, 0) / best.length;
    };
    const sNow = end, wNow = sNow === 0 ? live.word : wOf[sNow];
    const n = nOf[sNow] || 1;
    let frac = sNow === 0 ? live.frac : (liOf[sNow] + (tok[sNow] >= 0 ? 0.5 : 1)) / n;
    // finished a word: at its blank after the last letter for a moment, or already in a later word
    let doneUpTo = wNow - 1;
    if (sNow > 0 && tok[sNow] < 0 && liOf[sNow] === n - 1 && blanksAtEnd >= o.endBlanks) doneUpTo = wNow;
    // a longer pause inside the last word's blank, with all its letters heard: the reader has finished it too
    else if (sNow > 0 && tok[sNow] < 0 && blanksAtEnd >= o.endBlanks * 3 && said(wNow)) doneUpTo = wNow;
    // the last word of the passage, then a pause (0.6 s): finished (see saidLast)
    else if (sNow > 0 && tok[sNow] < 0 && blanksAtEnd >= o.endBlanks * 3 && saidLast(wNow)) doneUpTo = wNow;
    // The end of the passage: the reader is in its last word, has been saying it (voiced frames on it), and has
    // stopped (0.6 s). Nothing else is coming to confirm it, so the passage is finished; words the model could not
    // follow letter by letter (silent letters it does not hear, a long madd) are marked unclear, never green.
    // (remembered between looks: once silence follows, the alignment may change its mind about the last words)
    let voiced = 0, lastVoiced = -1;
    for (let t = 0; t < F; t++) if (path[t] && isLast(wOf[path[t]]) && frames[base + t][blank] < -0.7) { voiced++; lastVoiced = t; }
    const lw = words.length - 1, nearEnd = pos >= lw - 1;
    if (voiced >= 2 && nearEnd && clean(lw)) endSeen = Math.max(endSeen, dropped + base + lastVoiced);   // (the model's letters are short peaks: two frames of voice)
    let quiet = 0; for (let t = F - 1; t >= 0 && frames[base + t][blank] >= -0.7; t--) quiet++;
    const endOfPassage = endSeen >= 0 && pos < words.length && quiet >= o.endBlanks * 3 && dropped + base + F - quiet <= endSeen + 3;
    if (endOfPassage) doneUpTo = words.length - 1;
    // The live cursor only moves through a word while what is heard is that word (no other letters in it), and only
    // past words the reader really said: talk or a wrong ayah leaves it waiting at the reader's place.
    const liveOk = sNow > 0 && (wNow < pos || (clean(wNow) && !doubtful(wNow) && Array.from({ length: Math.max(0, wNow - pos) }, (_, k) => pos + k).every((k) => said(k))));
    if (sNow > 0 && wNow <= pos + 3) live = !liveOk ? { word: pos, frac: 0 } : frac >= 1 && doneUpTo === wNow ? { word: wNow + 1, frac: 0 } : { word: wNow, frac: Math.min(1, frac) };
    // the reader may be behind the committed words (repeating): the cursor follows them back

    // commit, never backwards. Only words the reader really said move the page on: the word the path ends on
    // must be clearly heard (its letters, with a fair score). Words the path ran over badly, or jumped over while
    // the reader said something else, are mistakes; nothing is committed while the reader is off the text.
    let target = doneUpTo;
    while (!endOfPassage && target >= pos && !said(target) && !(target === doneUpTo && saidLast(target))) target--;   // the last word that was really said
    const proposed = [];
    if (target >= pos) {
      // landing beyond the next word: the two words it lands on must both be said, one after the other
      // (three or more words on: three said in a row, so that a stray match far ahead never skips the reader's place)
      const solid = endOfPassage || target === pos || (target === pos + 1 && seen.get(pos)?.n && clean(pos)) || (target - 1 >= pos && said(target - 1) && (target - pos < 3 || said(target - 2)));
      // a run of words not on the path this long is an ayah (or part of one) left out: over a stretch that long the
      // letters of a word can be found somewhere in the other speech, so gapScore proves nothing there
      // Other words said in their place: between the words on the path either side of the gap, letters clearly heard
      // that belong to none of the words left out (nor their neighbours). A word the model only heard faintly leaves
      // its own letters there (a slow قال: ق, ل); another ayah recited in its place leaves other letters.
      const saidElse = (w) => {
        let a = w, b = w; while (a - 1 >= pos && !seen.get(a - 1)?.n) a--; while (b + 1 < w1 && !seen.get(b + 1)?.n) b++;
        // (no word before the gap on the path: from the last committed word on, even before the look-back window)
        const t0 = a - 1 >= 0 && seen.get(a - 1)?.n ? seen.get(a - 1).lastT + 1 : Math.max(-base, Math.min(0, anchor - dropped - base)), t1 = seen.get(b + 1)?.n ? seen.get(b + 1).firstT - 1 : F - 1;
        const own = new Set(); for (let k = Math.max(0, a - 1); k <= Math.min(words.length - 1, b + 1); k++) { ids[k].forEach((c) => own.add(c)); meta[k].alt.forEach((c) => own.add(c)); }
        let n = 0, prev = -1;
        // (only as long before the next word as the words left out take to say: a long pause or a held madd before the gap
        // is not where they belong)
        for (let t = Math.max(t0, t1 - o.subSpan * (b - a + 1)); t <= t1; t++) {
          const fr = frames[base + t]; let bc = -1, bv = fr[blank];
          for (let c = 0; c < C - 1; c++) if (c !== space && fr[c] > bv) { bv = fr[c]; bc = c; }
          const peak = bc >= 0 && bv > -0.7 ? bc : -1;
          if (peak >= 0 && peak !== prev && !SOFT.has(peak) && !own.has(peak)) n++;
          prev = peak;
        }
        return n >= o.subLetters;
      };
      const offRun = (w) => { let a = w, b = w; while (a - 1 >= pos && !seen.get(a - 1)?.n) a--; while (b + 1 <= target && !seen.get(b + 1)?.n) b++; return b - a + 1; };
      if (solid) for (let w = pos; w <= target; w++) {
        const r = seen.get(w);
        if (!r || !r.n) {
          // not on the path: were its letters heard around where it should be (run into its neighbours, as in
          // "bismillāh"), or was it left out / something else said in its place?
          const g = offRun(w) >= o.gapRun && !endOfPassage ? -8 : gapScore(w);
          // at the end of the passage the reader went on to its last word: a word not followed is unclear, not missed
          // (an optional word, the Bismillah before a surah, left out: passed over, not a mistake)
          proposed.push({ index: w, kind: opt[w] ? 'optional' : g >= o.weak || endOfPassage ? 'unclear' : 'missed', score: g, onPath: false, run: offRun(w), said: saidElse(w) });
        } else {
          const sc = lsc(w), cov = cover(w, r);
          const low = isLast(w) ? 0.25 : 0.34, part = isLast(w) ? 0.4 : 0.5;   // the last word: as in saidLast
          let kind = sc < o.bad || cov < low ? 'missed' : sc < o.weak || cov < part ? 'weak' : 'read';
          if (endOfPassage && kind !== 'read' && !said(w) && !saidLast(w)) kind = 'unclear';   // not followed letter by letter: worth checking
          // a look-alike word: one consonant said as another (خالدون for حاسدون) is a mistake, however close the rest
          let wl = wrongLetter(w);
          // (the Sheikh listener with the harakat model: every letter right, but a vowel said as another)
          if (!wl && (kind === 'read' || (o.hWeak && kind === 'weak')) && clean(w) && o.listener === 'sheikh') wl = harakaWrong(w);
          else o.hDebug?.({ w, skipped: kind, clean: clean(w), wl: !!wl });
          if (wl || !clean(w)) kind = 'missed';
          else if (kind === 'read' && doubtful(w)) kind = 'weak';
          // Every letter of the word heard in its place, nothing else heard inside it and no letter said as another: a
          // low score alone (one faint letter weighs heavily in a two-letter word: لم in "lam yalid", قل after a pause)
          // is not a wrong word. At worst it is unclear; a wrong word shows itself in wrong or foreign letters.
          else if (kind === 'missed' && cov >= 1 && heardOwn(w)) kind = 'weak';
          // proof: what shows the word was really said wrongly (a letter said as another, or other letters heard in it)
          proposed.push({ index: w, kind, score: sc, letter: wl ?? undefined, onPath: true, proof: !!wl || !clean(w) });
        }
      }
    }
    if (o.listener === 'sheikh') {
      // The Qāf Sheikh listener: word by word, in order, as a Sheikh listens. A word left out (an ayah jumped) or said
      // wrongly is never passed over: the reader is held at it ('skip' or 'wrong'), and nothing after it is taken until
      // it is recited. A wrong attempt is forgotten once it is reported, so the next attempt is judged afresh.
      for (const e of proposed) {
        // (the opening letters, الر, said in so many ways — each name drawn out to six counts — are never a hold: unclear at worst)
        if (e.kind === 'missed' && SPOKEN[words[e.index]]) e.kind = 'unclear';
        // (a word already reported as jumped past is only taken when it is now heard on its own, not run into others)
        if (e.kind === 'unclear' && !e.onPath && e.index === skipTold) break;
        // (the first word, cut off because the microphone opened while the reader was already saying it)
        if (e.kind === 'missed' && !e.onPath && !started && clipped && e.index === proposed[0].index) e.kind = 'unclear';
        // (he stops the reader only on proof of a mistake; a word the model could not hear well is unclear, not wrong)
        // (not a word already reported as jumped past: the reader must come back and recite it)
        if (e.kind === 'missed' && e.onPath && !e.proof && e.index !== skipTold) e.kind = 'weak';
        if (e.kind === 'weak' && e.index === skipTold && !said(e.index)) break;
        if (e.kind !== 'missed') { delete e.onPath; delete e.proof; delete e.run; delete e.said; events.push(e); pos = e.index + 1; continue; }
        if (!e.onPath) {
          // a jump is told only once three words after the gap have been said in a row: in ayahs that repeat their own
          // words (لم يلد ولم يولد) a slow reader is briefly matched further on, and the next looks put it right
          if (target - e.index < 3 || !said(target) || !said(target - 1) || !said(target - 2)) break;
          // One to three words in a row not heard, the reader going on clearly and nothing else said there: the model's
          // blind spot far more often than a reader's mistake (Minshawy's القوم المجرمين, Husary's قال), so they are
          // marked unclear, never a hold. Other words said in their place (e.said) are a mistake: held.
          const run = proposed.slice(proposed.indexOf(e)).findIndex((x) => x.onPath || x.kind !== 'missed');
          if (run >= 1 && run < o.gapRun && !e.said && skipTold !== e.index) { events.push({ index: e.index, kind: 'unclear', score: e.score }); pos = e.index + 1; continue; }
          // Second opinion on a longer jump: the same audio aligned with only the words from the gap on (no jump
          // possible). A slow reader still in the gap is explained about as well that way (a repeated phrase matched
          // further on): not told, and the reader is waited for. A reader who really left an ayah out is not (what they
          // recited has nowhere to go but "not the text").
          if (skipTold !== e.index && align(w0, Math.min(words.length, e.index + 6)).score > score - o.jumpProof) break;
          // one short word not heard (two letters, both soft: لم, ما, من after a long madd) is unclear, not a jump: an ayah
          // left out is several words in a row; a single longer word left out is still a jump
          const hard = ids[e.index].filter((c, li) => !SOFT.has(c) && !meta[e.index].opt.has(li)).length;
          if (run === 1 && hard <= 2 && skipTold !== e.index) { events.push({ index: e.index, kind: 'unclear', score: e.score }); pos = e.index + 1; continue; }
          // sub: something else was recited in its place (a wrong ayah), not simply left out
          if (skipTold !== e.index) { skipTold = e.index; events.push({ index: e.index, kind: 'skip', to: target, score: e.score, sub: fillVoiced >= 10 }); }
        } else {
          if (e.index === skipTold) break;   // (already told it was left out: waiting for the reader to come back to it)
          // held once already at this word and recited again: the reader goes on, the word marked to check later
          // (amber, never green). Holding a reader twice at one word is what frustrates most, and the model is not
          // sure enough of a single letter to do it.
          if (wrongTold === e.index) { events.push({ index: e.index, kind: 'weak', score: e.score, letter: e.letter, recheck: true }); pos = e.index + 1; wrongTold = -1; continue; }
          wrongTold = e.index;
          events.push({ index: e.index, kind: 'wrong', score: e.score, letter: e.letter });
          anchor = dropped + frames.length - 1;
        }
        break;
      }
      const lastOk = events.filter((e) => e.kind !== 'wrong' && e.kind !== 'skip').at(-1);
      if (lastOk) { started = true; const r = seen.get(lastOk.index); if (r) anchor = Math.max(anchor, dropped + base + Math.max(0, r.lastT - 2)); }
    } else if (proposed.length) {
      // Red only with proof. A word on the path with no wrong or foreign letter in it, or one to three words the path
      // went past while the reader carried on clearly, is the model not hearing well (short words: ما, ان, ثم, هو),
      // marked unclear, not wrong. Four or more words in a row not heard is a part of an ayah left out: marked.
      for (const e of proposed) {
        if (e.kind === 'missed' && (SPOKEN[words[e.index]] || (e.onPath ? !e.proof : e.run < o.gapRun && !e.said))) e.kind = e.onPath ? 'weak' : 'unclear';
        delete e.onPath; delete e.proof; delete e.run; delete e.said; events.push(e); pos = e.index + 1;
      }
      started = true;
      const r = seen.get(target);
      if (r) anchor = dropped + base + Math.max(0, r.lastT - 2);
    }
    // the reader has been saying something that is not the text for a while (not silence: silence is blank)
    // speech since the last committed word that is not the text: voiced frames (not blank: a pause to think is
    // never a mistake) other than those of words the reader really said, including words repeated behind
    let off = 0;
    for (let t = 0; t < F; t++) {
      const s = path[t];
      if (s !== 0 && said(wOf[s])) continue;
      if (frames[base + t][blank] < -0.7) off++;
    }
    if (events.length) offTold = false;
    wrongNow = off >= o.wrongAfter && !offTold;
    if (wrongNow) offTold = true;
    return { pos, word: live.word, frac: live.frac, events, inFiller: sNow === 0, back: live.word < pos, wrong: wrongNow };
  }

  // The page supplies the words from its own position on. extend(): same place, more words (or corrected ones)
  // from the committed position; advance(k): the page moved on k words by itself (the Sheikh said them, a hint).
  function extend(list, hlist) { const n = words.length; words = words.slice(0, pos).concat(list); ids = words.map(toIds); meta = ids.map(metaOf); opt = words.map((w) => w.startsWith('?')); hk = hk && hlist ? hk.slice(0, pos).concat(hlist) : null; if (words.length !== n) endSeen = -1; }
  function advance(k) { endSeen = -1; offTold = false; skipTold = -1; wrongTold = -1; pos = Math.min(words.length, pos + k); live = { word: pos, frac: 0 }; const a = dropped + frames.length - 2; if (a > anchor) anchor = a; }
  function reset(list, hlist) { endSeen = -1; skipTold = -1; wrongTold = -1; fresh = true; clipped = false; words = list.slice(); ids = words.map(toIds); meta = ids.map(metaOf); opt = words.map((w) => w.startsWith('?')); hk = hlist ? hlist.slice() : null; pos = 0; dropped += frames.length; frames.length = 0; vframes.length = 0; anchor = dropped; started = false; live = { word: 0, frac: 0 }; }

  return { push, write, update, moveTo, extend, advance, reset, get pos() { return pos; }, get words() { return words; } };
}
