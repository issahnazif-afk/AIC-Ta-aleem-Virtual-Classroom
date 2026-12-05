// Memory Pairs: the rules of the game, with no page and no sound, so the same code runs the board on one screen
// (alone or taking turns) and in an online room (cloudflare/pairs-room.js, which holds the faces until they are turned).
//
// A card: { id, pair, face: { show, sub?, ar?, latin?, small?, hear? } }. Two cards with the same `pair` match.
// A game: { cards: [{ ...card, gone }], open: [i, j?], turn, players: [{ id, name, pairs, misses, streak }], moves, over }
//   Turn a card face up: flip(game, i). When two are up they either match (both go, the player keeps the turn) or miss
//   (they stay up for a moment so everyone can see them, then settle() turns them down and the next player goes).

export const MAX_PLAYERS = 8;
export const COLOURS = ['#E0565B', '#3F8FD6', '#3FA27B', '#F2A93B', '#E27CB3', '#8C6D4F', '#2BA6A6', '#6B7A8F'];

// cards from a list of pairs [{ key, a: face, b: face }]: `n` pairs, never two pairs with the same face
export function deal(pairs, n, rnd = Math.random) {
  const pool = shuffle(pairs, rnd), chosen = [];
  for (const p of pool) {
    if (chosen.length >= n) break;
    if (chosen.some((c) => c.a.show === p.a.show || c.b.show === p.b.show || c.a.show === p.b.show || c.b.show === p.a.show)) continue;
    chosen.push(p);
  }
  return shuffle(chosen.flatMap((p, k) => [{ pair: k, face: p.a }, { pair: k, face: p.b }]), rnd).map((c, i) => ({ id: i, ...c }));
}

export function newGame(cards, players) {
  return {
    cards: cards.map((c) => ({ ...c, gone: false })),
    open: [],
    turn: 0,
    players: players.map((p) => ({ id: p.id, name: p.name, pairs: 0, misses: 0, streak: 0 })),
    moves: 0,
    over: false,
  };
}

// → { ok:false } | { ok:true, kind:'open'|'match'|'miss', i, j? }
export function flip(g, i) {
  if (g.over || g.open.length >= 2) return { ok: false };
  const c = g.cards[i];
  if (!c || c.gone || g.open.includes(i)) return { ok: false };
  g.open.push(i);
  if (g.open.length === 1) return { ok: true, kind: 'open', i };
  const [a, b] = g.open, p = g.players[g.turn];
  g.moves++;
  if (g.cards[a].pair === g.cards[b].pair) {
    g.cards[a].gone = g.cards[b].gone = true;
    g.open = [];
    if (p) { p.pairs++; p.streak++; }
    if (g.cards.every((x) => x.gone)) g.over = true;
    return { ok: true, kind: 'match', i: a, j: b };
  }
  if (p) { p.misses++; p.streak = 0; }
  return { ok: true, kind: 'miss', i: a, j: b };
}

// after a miss: turn the two cards down and pass the turn on (to the next player still in the game)
export function settle(g, present = () => true) {
  g.open = [];
  passTurn(g, present);
}
export function passTurn(g, present = () => true) {
  const n = g.players.length;
  for (let k = 1; k <= n; k++) { const t = (g.turn + k) % n; if (present(g.players[t])) { g.turn = t; return; } }
}

// most pairs first; on equal pairs, fewer misses first; the same place for a true tie
export function standings(g) {
  const rows = g.players.map((p, k) => ({ ...p, k })).sort((x, y) => y.pairs - x.pairs || x.misses - y.misses || x.k - y.k);
  let place = 0;
  rows.forEach((r, n) => { place = n && r.pairs === rows[n - 1].pairs && r.misses === rows[n - 1].misses ? place : n + 1; r.place = place; });
  return rows;
}
export const winners = (g) => standings(g).filter((r) => r.place === 1);
export const pairsLeft = (g) => g.cards.filter((c) => !c.gone).length / 2;

// stars for playing alone: how many turns it took, against the fewest possible
export function soloStars(moves, pairs) {
  const r = moves / Math.max(1, pairs);
  return r <= 1.7 ? 3 : r <= 2.5 ? 2 : 1;
}

export function shuffle(xs, rnd = Math.random) {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
