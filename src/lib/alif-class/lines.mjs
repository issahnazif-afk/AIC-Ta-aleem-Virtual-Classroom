// Everything the Sheikh says in English in the Alif Ba class. Every sentence is fixed, so each one is recorded once in
// his voice (scripts/voice/narration-list.mjs lists them as the Sheikh's lines: Kokoro at deploy, then his own voice
// when it is recorded). The Arabic he says (the letters, the syllables, «ٱقْرَأْ», «أَحْسَنْتَ») are his Arabic clips.

// what each sign is called, in the words of the booklet
export const SIGN = {
  a: 'fat-ha', i: 'kes-ra', u: 'dom-ma', aa: 'alif madd', ii: 'ya madd', uu: 'waw madd',
  an: 'two fat-ha', in: 'two kes-ra', un: 'two dom-ma', sukun: 'sukun', shadda: 'shadda', sk: 'sukun', sh: 'shadda', name: 'letter name',
};
// the sound each short sign makes
const SOUND = { a: 'a', i: 'i', u: 'u', aa: 'aa', ii: 'ee', uu: 'oo', an: 'an', in: 'in', un: 'un' };

export const L = {
  introTeach: 'In Teach me, I read first, and then you read after me. Listen carefully, then read it just as I did.',
  introCorrect: 'In Sheikh corrects, you read and I listen. If something is not right, I will stop you and show you how it is read.',
  introFree: 'In Free reading, you read the whole page on your own. I will follow along quietly, and at the end I will tell you how you did.',
  mic: 'Please allow the microphone, so that I can hear you read.',
  micNo: 'I cannot hear you, because the microphone is not allowed. You can still listen to me read in Teach me.',
  loading: 'I am getting ready to listen. The first time takes a little while.',
  noEar: 'I cannot listen on this device. Read each one aloud, and then tap Next.',
  notHeard: 'I did not hear you. Please read a little louder, close to the microphone.',
  offTrack: 'That did not sound like this one. Look at it carefully, and read it again.',
  listenAgain: 'Listen to me once more.',
  together: 'Let us read that one again together.',
  moveOn: 'We will practise that one again later, in sha’ Allah. On to the next.',
  letter: 'Look closely at this letter. Listen to how it is read.',
  name: 'Look closely at this letter. Its name is read like this.',
  madd: 'Hold the Madd letter longer, for the length of one alif. Listen.',
  tanween: 'Do not forget the tanween at the end. It ends with a nun sound. Listen.',
  sukun: 'This letter has a sukun, so it has no vowel of its own. Join it to the letter before it. Listen.',
  pageDone: 'That is the end of this page.',
  allRight: 'Masha’Allah, you read every one of them right!',
  noWeak: 'I did not find any letter or sign that was hard for you today. Excellent!',
  keepGoing: 'A few small slips. Read this page once more with me, and it will be easy, in sha’ Allah.',
  hardLetters: 'These letters were the hardest for you:',
  planAsk: 'Shall we make a plan together, to make these easy for you?',
  planPace: 'How much time can you give to this each day?',
  planNext: 'Your next step is ready. Shall we begin?',
  planDone: 'Masha’Allah! You have finished our plan. Now read the whole page freely once more, so that we can see how much you have grown.',
  welcomeBack: 'Assalamu alaykum! Welcome back to our reading class.',
  welcome: 'Assalamu alaykum! Welcome to our reading class. Choose how you would like to learn today.',
};

// "This one has a kes-ra, not a dom-ma. It says i. Listen."
export const harakaLine = (want, got) => `This one has a ${SIGN[want]}, not a ${SIGN[got]}. It says ${SOUND[want]}. Listen.`;
// "You read about 70 percent of them right the first time." (all, or none, is said as it is)
export const pctLine = (p) => {
  const r = Math.round(p / 10) * 10;
  if (p >= 100) return 'You read all of them right the first time.';
  if (p <= 0) return 'This time none of them were right the first time. That is how we learn, so let us keep going.';
  if (r === 0) return 'You read a few of them right the first time.';
  return `You read ${r === p ? '' : 'about '}${r} percent of them right the first time.`;
};
export const hardSignLine = (s) => `The sign that needs the most practice is the ${SIGN[s]}.`;
export const mixLine = (a, b) => `Sometimes you read the ${SIGN[a]} as a ${SIGN[b]}.`;
export const planLine = (n) => `Here is our plan. It has ${n} steps, and we will do them one at a time, in sha’ Allah.`;

const FAMILIES = [['a', 'i', 'u'], ['aa', 'ii', 'uu'], ['an', 'in', 'un']];
// every sentence, for the recorder
export function allLines() {
  const out = new Set(Object.values(L));
  for (const f of FAMILIES) for (const a of f) for (const b of f) if (a !== b) { out.add(harakaLine(a, b)); out.add(mixLine(a, b)); }
  for (let p = 0; p <= 100; p++) out.add(pctLine(p));
  for (const s of Object.keys(SIGN)) if (s !== 'name') out.add(hardSignLine(s));
  for (let n = 2; n <= 8; n++) out.add(planLine(n));
  return [...out];
}
