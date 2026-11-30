// The example class shown when this copy of the site has no class server (and marked "Example" on the page).
// Made from relative dates so it always looks current. The names are made up.
const NAMES = [
  ['Maryam Ahmed', 'f'], ['Yusuf Ali', 'm'], ['Aisha Rahman', 'f'], ['Ibrahim Hassan', 'm'], ['Zainab Omar', 'f'], ['Bilal Mensah', 'm'],
  ['Khadijah Yusuf', 'f'], ['Hamza Abdullah', 'm'], ['Safiya Bello', 'f'], ['Idris Karim', 'm'], ['Hafsa Musa', 'f'], ['Musa Diallo', 'm'],
];
const SURAHS = ['Al-Fatihah 1:1–7', 'An-Nas 114:1–6', 'Al-Falaq 113:1–5', 'Al-Ikhlas 112:1–4', 'Al-Kawthar 108:1–3', 'Al-Asr 103:1–3', 'An-Naba 78:1–16'];
const LETTERS = ['ث', 'ح', 'خ', 'ذ', 'ص', 'ض', 'ظ', 'ع', 'غ', 'ق'];
const ACTS = ['recite', 'alifba', 'learn', 'stories', 'deen', 'trail', 'seerah', 'maze'];
const pad = (n) => String(n).padStart(2, '0');
const dk = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// a small fixed random sequence, so the example is the same every time
function rng(seed) { let x = seed; return () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648); }

export function sampleClass(code = 'LEVEL-2') {
  const level = Number(/(\d)/.exec(code)?.[1]) || 2;
  const r = rng(7 + level), now = Date.now(), day = 864e5;
  const students = [], sessions = [], games = [], acts = [], stars = [];
  NAMES.forEach(([name, gender], i) => {
    const username = name.split(' ')[0].toLowerCase() + (i + 1);
    const keen = [0.85, 0.7, 0.6, 0.5, 0.75, 0.3, 0.9, 0.15, 0.55, 0.65, 0.0, 0.45][i];
    const reading = {}, active = [];
    let last = 0;
    for (let d = 20; d >= 0; d--) {
      if (r() > keen) continue;
      const t = new Date(now - d * day); t.setHours(16 + Math.floor(r() * 4), Math.floor(r() * 60));
      if (t.getTime() > now) continue;
      const key = dk(t); active.push(key); last = Math.max(last, t.getTime());
      if (r() < 0.6) reading[key] = 3 + Math.floor(r() * 18);
      if (r() < 0.45) sessions.push({ u: username, at: t.getTime(), minutes: 4 + Math.floor(r() * 12), type: r() < 0.3 ? 'Hifz test' : 'Mujawwadah (reading)', level: 'Beginner', passage: SURAHS[Math.floor(r() * SURAHS.length)], ayahs: '', words: 20 + Math.floor(r() * 60), pct: Math.round(45 + keen * 45 + r() * 12), grade: '', mistakes: Math.floor(r() * 6), top: ['Forgotten (Sheikh prompted) ×' + (1 + Math.floor(r() * 3)), 'Wrong word ×' + Math.floor(r() * 3)].join('; '), review: '' });
      if (r() < 0.55) games.push({ u: username, at: t.getTime() + 6e5, game: level <= 2 ? 'Letter Detective' : 'Match the Deen', lesson: level <= 2 ? 'Lesson 1 · The letters' : 'Names of Allah', accuracy: Math.round(50 + keen * 40 + r() * 10), practise: r() < 0.6 ? LETTERS.filter(() => r() < 0.2).join(' ') : '', known: level <= 2 ? 10 + Math.floor(keen * 18) : null, minutes: 3 + Math.floor(r() * 6) });
      acts.push({ u: username, at: t.getTime(), act: ACTS[Math.floor(r() * ACTS.length)] });
      if (r() < 0.3) acts.push({ u: username, at: t.getTime() + 9e5, act: ACTS[Math.floor(r() * ACTS.length)] });
    }
    if (i % 3 === 0) stars.push({ u: username, at: now - 2 * day, stars: 1 + (i % 2), why: 'Great recitation' });
    students.push({
      username, name, gender, className: `Level ${level}`, stars: 40 + Math.floor(keen * 220), streak: keen > 0.8 ? 5 : keen > 0.5 ? 2 : 0, badges: Math.floor(keen * 6),
      badgeNames: ['First Steps', 'Quran Explorer', 'Steady Steps', 'Garden Grower', 'Rising Star'].slice(0, Math.floor(keen * 5)).join(', '),
      lastActivity: last ? new Date(last).toISOString() : '', reading, ayahsEver: Math.floor(keen * 400), active, recits: [], surahs: [],
      joined: new Date(now - 60 * day).toISOString(), lastSignIn: last ? new Date(last).toISOString() : '',
    });
  });
  return { classCode: code, className: `Level ${level}`, all: false, classes: [{ code, name: `Level ${level}` }], students, sessions, games, acts, stars };
}

// a few plain questions for trying the class quiz on a copy of the site with no class server
// (the real quiz uses the school's Question bank: only rows a teacher approved)
export const SAMPLE_QUESTIONS = [
  { id: 'X1', game: 'journey', kind: 'choice', topic: 'Example questions', levels: '1-4', prompt: 'How many daily prayers are there?', answer: 'Five', wrong: ['Three', 'Four', 'Six'], explain: 'Fajr, Dhuhr, Asr, Maghrib and Isha.' },
  { id: 'X2', game: 'journey', kind: 'choice', topic: 'Example questions', levels: '1-4', prompt: 'Which surah opens the Quran?', answer: 'Al-Fatihah', wrong: ['Al-Ikhlas', 'An-Nas', 'Al-Baqarah'], explain: 'Al-Fatihah means “The Opening”.' },
  { id: 'X3', game: 'journey', kind: 'choice', topic: 'Example questions', levels: '1-4', prompt: 'In which month do Muslims fast?', answer: 'Ramadan', wrong: ['Shawwal', 'Rajab', 'Muharram'], explain: '' },
  { id: 'X4', game: 'journey', kind: 'choice', topic: 'Example questions', levels: '1-4', prompt: 'How many surahs are in the Quran?', answer: '114', wrong: ['99', '100', '120'], explain: '' },
  { id: 'X5', game: 'journey', kind: 'choice', topic: 'Example questions', levels: '1-4', prompt: 'Who was the first prophet?', answer: 'Adam (peace be upon him)', wrong: ['Nuh (peace be upon him)', 'Ibrahim (peace be upon him)', 'Musa (peace be upon him)'], explain: '' },
  { id: 'X6', game: 'salah', kind: 'order', topic: 'Example questions', levels: '1-4', prompt: 'Put these in order', answer: 'Takbir|Recite Al-Fatihah|Ruku|Sujud', wrong: [], explain: 'The order of the first rak‘ah.' },
  { id: 'X7', game: 'match', kind: 'pair', topic: 'Example questions', levels: '1-4', prompt: 'ٱلرَّحْمَٰن · Ar-Rahman', answer: 'The Most Gracious', wrong: [], explain: '' },
  { id: 'X8', game: 'match', kind: 'pair', topic: 'Example questions', levels: '1-4', prompt: 'ٱلْخَالِق · Al-Khaliq', answer: 'The Creator', wrong: [], explain: '' },
  { id: 'X9', game: 'match', kind: 'pair', topic: 'Example questions', levels: '1-4', prompt: 'ٱلسَّمِيع · As-Sami‘', answer: 'The All-Hearing', wrong: [], explain: '' },
];
