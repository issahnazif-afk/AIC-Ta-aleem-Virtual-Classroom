// What the Sheikh calls the learner's activity in "I know you are enjoying …", from the name a page gives (or its
// title) and its path. One place for it: the page shows these words and scripts/voice/prayer-list.mjs records the
// Sheikh saying exactly them (public/voice/prayer/act-<slug>.mp3).
//   niceActivity(raw, path) → the words shown and said, or '' (a page with no activity: "what you are doing")
//   spoken(text)            → the same words as the voice is given them (numbers written out)
//   slug(text)              → the clip's name

const GENERIC = new Set(['home', 'sign in', 'privacy', 'search', 'family', 'about and sources', "ta'aleem", 'taaleem']);

export function niceActivity(raw, path = '') {
  let a = String(raw || '')
    .replace(/[’‘]/g, "'")
    .split(/\s[|·]\s/)[0]
    .replace(/\s*\(.*?\)\s*/g, ' ')
    .trim();
  if (!a || GENERIC.has(a.toLowerCase())) return '';
  if (/\/quran\/surah\/\d+/.test(path)) return `Surah ${a}`;
  if (/\/quran\/letters\/[^/]+/.test(path)) return `the letter ${a.replace(/[؀-ۿ]/g, '').trim()}`;
  return a;
}

export const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
function words(n) {
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : '');
  return ONES[Math.floor(n / 100)] + ' hundred' + (n % 100 ? ' and ' + words(n % 100) : '');
}
export const spoken = (text) => text.replace(/\d+/g, (d) => (+d < 1000 ? words(+d) : d)).replace(/ā/g, 'aa').replace(/ī/g, 'ee').replace(/ū/g, 'oo');
