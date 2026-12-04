// The Letter Garden page (src/pages/play/letter-garden/): the garden (#/) and its games (#/alpaca, #/kitty, ...).
// Opened from the classroom, which hands over the student's sign-in for this tab (sessionStorage 'garden-me'); opened
// on its own it plays as a guest. A lit lantern goes into the student's progress (progress.letterGarden), counts as an
// activity for the stars and missions (src/lib/rewards.mjs) and adds to the weekly leaderboard as a game.
import { configure, getProgress, saveProgress, boardAdd } from '../classlog.mjs';
import { record } from '../rewards.mjs';
import { u } from '../url.mjs';
import { startWorld } from './world.mjs';
import { startGame, GAME_IDS } from './games.mjs';
import { STOP, STOPS } from './rules.mjs';
import { stop as hushAll } from './voice.mjs';

const LOCAL = 'letter-garden';
const loadLocal = () => { try { return JSON.parse(localStorage.getItem(LOCAL)) ?? {}; } catch { return {}; } };
const saveLocal = (v) => { try { localStorage.setItem(LOCAL, JSON.stringify({ ...loadLocal(), ...v })); } catch {} };

export async function start(root) {
  let me = null;
  try { me = JSON.parse(sessionStorage.getItem('garden-me') || 'null'); } catch {}
  if (me?.url) configure(me.url);
  let progress = me?.token ? await getProgress({ token: me.token, username: me.username }).catch(() => ({})) : (loadLocal().guestProgress ?? {});
  const lg = () => (progress.letterGarden ??= { lanterns: {}, right: 0, tries: 0 });
  const persist = () => (me?.token ? saveProgress({ token: me.token, username: me.username, progress }) : Promise.resolve(saveLocal({ guestProgress: progress })));
  const atKey = `garden-at-${me?.username ?? 'guest'}`;
  const home = u('');

  let stopNow = () => {};
  function route() {
    stopNow(); hushAll(); root.replaceChildren();
    const id = location.hash.replace(/^#\/?/, '').split('?')[0];
    if (GAME_IDS.includes(id)) {
      document.title = `${STOP[id].name} · Letter Garden · Ta'aleem`;
      stopNow = startGame(id, root, {
        title: STOP[id].name, back: '#/',
        onAnswer: (right) => { const s = lg(); s.tries++; if (right) s.right++; },
        onLantern: () => {
          const s = lg(); s.lanterns[id] = (s.lanterns[id] ?? 0) + 1;
          record(progress, { kind: 'alifba', key: `letter-garden:${id}`, score: s.lanterns[id], good: true, gardenPalms: me?.palms ?? 0 });
          persist();
          if (me?.token) boardAdd({ token: me.token, act: 'games', good: true }).catch(() => {});
        },
      });
      return;
    }
    document.title = "Letter Garden · Ta'aleem";
    let at = 0; try { at = +sessionStorage.getItem(atKey) || 0; } catch {}
    const w = startWorld(root, {
      at, lanterns: lg().lanterns, home,
      onEnter: (gid, i) => { try { sessionStorage.setItem(atKey, String(i)); } catch {} location.hash = `#/${gid}`; },
    });
    stopNow = () => { try { sessionStorage.setItem(atKey, String(w.at())); } catch {} w.stop(); persist(); };
  }
  addEventListener('hashchange', route);
  addEventListener('pagehide', () => persist());
  // a game asked for by the Alif Ba journey (?game=kitty) starts with Fox at its house
  const want = new URLSearchParams(location.search).get('game');
  if (want && GAME_IDS.includes(want) && !location.hash) { try { sessionStorage.setItem(atKey, String(STOPS.findIndex((s) => s.id === want))); } catch {} history.replaceState(null, '', `${location.pathname}#/${want}`); }
  route();
}
