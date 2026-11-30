// The teacher dashboard's numbers, worked out from what the class server sends (apps-script/Code.gs, teacherClass):
//   students  each student's saved progress (childView): reading days, recitations, rewards days, stars, streak
//   sessions  rows of the class's Sessions tab (recitations to the Sheikh in the classroom)
//   games     rows of the class's Games tab (Alif Ba, Play & Learn, stories …)
//   acts      leaderboard rows (one per finished activity of any kind), for the activity mix
//   stars     class stars the teacher gave
// Pure functions, no page: also used by the parent view later (the same week, one child).

const pad = (n) => String(n).padStart(2, '0');
export const dayKey = (d) => { d = new Date(d); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

// Monday to Sunday in the teacher's own time; back = 0 this week, 1 last week, 'recent' the last 7 days to today
export function weekOf(back = 0, now = new Date()) {
  const d = new Date(now); d.setHours(0, 0, 0, 0);
  if (back === 'recent') d.setDate(d.getDate() - 6);
  else d.setDate(d.getDate() - ((d.getDay() + 6) % 7) - 7 * back);
  return Array.from({ length: 7 }, (_, i) => { const x = new Date(d); x.setDate(d.getDate() + i); return x; });
}

export const ACT_NAMES = {
  hifz: 'Hifz test', recite: 'Quran recitation', alifba: 'Alif Ba', learn: 'Play & Learn', stories: 'Stories', reading: 'Reading',
  seerah: 'Seerah', guardians: 'Guardians', maze: 'Maze', adventure: 'Adventure', trail: 'Noor Trail', deen: 'Islamic Studies', games: 'Games',
};

// recitations: the Sessions rows, plus saved recitations (progress.recits) that have no session row near them
function recitationsOf(s, sessions) {
  const own = sessions.filter((x) => x.u === s.username.toLowerCase()).map((x) => ({
    at: x.at, mode: /hifz/i.test(x.type) ? 'hifz' : 'reading', label: x.passage, pct: x.pct, grade: x.grade, minutes: x.minutes, top: x.top, review: x.review, words: x.words,
  }));
  for (const r of s.recits ?? []) {
    if (own.some((x) => Math.abs(x.at - r.at) < 10 * 60e3)) continue;
    own.push({ at: r.at, mode: r.mode === 'hifz' ? 'hifz' : 'reading', label: r.label, pct: r.pct, grade: '', minutes: null, top: '', review: '', words: Number(r.counts?.words) || null });
  }
  return own.sort((a, b) => b.at - a.at);
}

const avg = (xs) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);

// one student's week
export function studentWeek(s, data, keys, now = Date.now()) {
  const u = s.username.toLowerCase();
  const inWeek = (t) => keys.includes(dayKey(t));
  const recits = recitationsOf(s, data.sessions ?? []);
  const games = (data.games ?? []).filter((g) => g.u === u).sort((a, b) => b.at - a.at);
  const acts = (data.acts ?? []).filter((a) => a.u === u);
  const stars = (data.stars ?? []).filter((a) => a.u === u);
  const wR = recits.filter((r) => inWeek(r.at)), wG = games.filter((g) => inWeek(g.at)), wA = acts.filter((a) => inWeek(a.at));
  const active = new Set([
    ...(s.active ?? []), ...Object.keys(s.reading ?? {}).filter((d) => s.reading[d] > 0),
    ...recits.map((r) => dayKey(r.at)), ...games.map((g) => dayKey(g.at)), ...acts.map((a) => dayKey(a.at)),
  ]);
  const days = keys.map((d) => active.has(d));
  const mix = {};
  for (const a of wA) mix[a.act] = (mix[a.act] ?? 0) + 1;
  const pcts = wR.map((r) => r.pct).filter((x) => typeof x === 'number');
  const accs = wG.map((g) => g.accuracy).filter((x) => typeof x === 'number');
  const minutes = [...wR, ...wG].reduce((n, x) => n + (Number(x.minutes) || 0), 0);
  const last = Math.max(s.lastActivity ? new Date(s.lastActivity).getTime() : 0, ...recits.map((r) => r.at), ...games.map((g) => g.at), ...acts.map((a) => a.at), 0);
  const idle = last ? Math.floor((now - last) / 864e5) : null;
  const practise = {};
  for (const g of games.slice(0, 12)) for (const x of String(g.practise || '').split(/[\s,،·;]+/).filter(Boolean)) practise[x] = (practise[x] ?? 0) + 1;
  // the last two weeks, for "needs a nudge" (a quiet week alone is not enough to worry)
  const recent = (t) => now - t < 14 * 864e5;
  const p14 = recits.filter((r) => recent(r.at) && typeof r.pct === 'number').map((r) => r.pct);
  const a14 = games.filter((g) => recent(g.at) && typeof g.accuracy === 'number').map((g) => g.accuracy);
  const flags = [];
  if (idle == null) flags.push({ k: 'never', text: 'Has not started yet' });
  else if (idle >= 7) flags.push({ k: 'idle', text: `Not active for ${idle} days` });
  if (p14.length >= 2 && avg(p14) < 60) flags.push({ k: 'recite', text: `Recitation ${avg(p14)}% right first time` });
  if (a14.length >= 3 && avg(a14) < 60) flags.push({ k: 'games', text: `Games ${avg(a14)}% accuracy` });
  return {
    s, days, daysOn: days.filter(Boolean).length, last, idle,
    ayahs: keys.reduce((n, d) => n + (Number(s.reading?.[d]) || 0), 0),
    recits: wR, allRecits: recits, recitPct: avg(pcts), games: wG, allGames: games, gamePct: avg(accs), minutes, mix,
    stars: stars.filter((a) => inWeek(a.at)).reduce((n, a) => n + a.stars, 0), allStars: stars,
    practise: Object.entries(practise).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([x]) => x),
    flags,
  };
}

// the whole class
export function classWeek(data, back = 0, now = new Date()) {
  const days = weekOf(back, now), keys = days.map(dayKey);
  const rows = (data.students ?? []).map((s) => studentWeek(s, data, keys, now.getTime()));
  const n = rows.length, activeN = rows.filter((r) => r.daysOn > 0).length;
  const pcts = rows.flatMap((r) => r.recits.map((x) => x.pct)).filter((x) => typeof x === 'number');
  const accs = rows.flatMap((r) => r.games.map((x) => x.accuracy)).filter((x) => typeof x === 'number');
  const mix = {}, practise = {}, mistakes = {};
  for (const r of rows) {
    for (const [k, v] of Object.entries(r.mix)) mix[k] = (mix[k] ?? 0) + v;
    for (const g of r.games) for (const x of String(g.practise || '').split(/[\s,،·;]+/).filter(Boolean)) practise[x] = (practise[x] ?? 0) + 1;
    for (const x of r.recits) for (const part of String(x.top || '').split(';')) {
      const m = /^\s*(.+?)\s*×\s*(\d+)\s*$/.exec(part);
      if (m) mistakes[m[1]] = (mistakes[m[1]] ?? 0) + Number(m[2]);
    }
  }
  const sort = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]);
  return {
    days, keys, rows, n, activeN,
    daily: keys.map((_, i) => rows.filter((r) => r.days[i]).length),
    ayahs: rows.reduce((a, r) => a + r.ayahs, 0),
    recitations: rows.reduce((a, r) => a + r.recits.length, 0), recitPct: avg(pcts),
    games: rows.reduce((a, r) => a + r.games.length, 0), gamePct: avg(accs),
    minutes: rows.reduce((a, r) => a + r.minutes, 0),
    stars: rows.reduce((a, r) => a + r.stars, 0),
    mix: sort(mix), practise: sort(practise).slice(0, 14), mistakes: sort(mistakes).slice(0, 6),
    nudge: rows.filter((r) => r.flags.length).sort((a, b) => (b.idle ?? 999) - (a.idle ?? 999)),
  };
}

// "1-4", "2-4", "3", "1,3" → does it include this level?
export function levelOk(levels, n) {
  for (const part of String(levels || '1-4').split(',')) {
    const m = /^\s*(\d)\s*(?:-\s*(\d))?\s*$/.exec(part);
    if (m && n >= Number(m[1]) && n <= Number(m[2] ?? m[1])) return true;
  }
  return false;
}
