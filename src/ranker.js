// Learns how hard the family finds things, then picks a week of puzzles to suit.
// No outside services and nothing random that can't be repeated: the same scores always give the same week.

export const LEVELS = ['gentle', 'medium', 'hard'], STARTERS = { gentle: 3, medium: 2, hard: 1 };
export const SPARE = 14;                                  // leave this many unused, or the last weeks have no real choice
// How hard each level should be, one step apart. People rate a puzzle against what they'd expect of its level, so
// "about right" for a Gentle is a 2 here, and "easy" for a Hard is a 3.
const TARGET = { gentle: 2, medium: 3, hard: 4 };
export const absolute = (rating, level) => level ? TARGET[level] + rating - 3 : rating;   // the first ten had no level to judge them by

/* ---------- themes that belong together ---------- */

export const GROUPS = {
  living: ['Birds', 'Sea life', 'Trees and woodland', 'Biology', 'Anatomy', 'British wildlife', 'Insects', 'Dinosaurs and fossils'],
  earth: ['Mountains and ice', 'Rivers and coasts', 'Volcanoes and rocks', 'Maps and exploration', 'Sea life', 'Explorers', 'The Voyage of the Beagle', 'Dinosaurs and fossils'],
  ancient: ['Ancient Egypt', 'Ancient Greece', 'Ancient Rome', 'British history', 'Mythology'],
  britain: ['British history', 'London'],
  places: ['London', 'US cities', 'Vancouver', 'Maps and exploration'],
  darwin: ['Darwin’s favourite words', 'The Voyage of the Beagle', 'Biology', 'Scientists', 'Explorers'],
  war: ['Military terms', 'British history', 'Ancient Rome'],
  leisure: ['Cocktails', 'Wine', 'Poker', 'Cooking', 'Christmas'],
  festivals: ['Christmas', 'Halloween'],
  religion: ['The Bible', 'Saints', 'Christmas'],
  popular: ['Star Wars', 'Rock bands', 'The Olympics', 'Motown', 'The Lord of the Rings'],
  society: ['Political economy', 'Current affairs', 'Politicians', 'British history'],
  ideas: ['Philosophy', 'Philosophers', 'Psychology'],
  science: ['Biology', 'Chemistry', 'Physics', 'Maths', 'Scientists', 'Astronomy', 'Darwin’s favourite words'],
  arts: ['Ballet', 'Literature', 'Authors', 'Composers', 'Artists', 'Musical terms', 'Architecture', 'Shakespeare’s characters', 'Rock bands', 'Motown', 'The Lord of the Rings'],
  people: ['Scientists', 'Philosophers', 'Authors', 'Composers', 'Artists', 'Politicians', 'Explorers', 'Shakespeare’s characters'],
};
export const THEMES = [...new Set(Object.values(GROUPS).flat())].sort();
const groupsOf = Object.fromEntries(THEMES.map(t => [t, Object.keys(GROUPS).filter(g => GROUPS[g].includes(t))]));
export const related = (a, b) => a == b || (groupsOf[a] || []).some(g => groupsOf[b]?.includes(g));

// close enough to keep off neighbouring days as well
const CLOSE = new Set([
  'Authors|Literature', 'Philosophy|Philosophers', 'Politicians|Current affairs', 'Politicians|Political economy',
  'Politicians|British history', 'Current affairs|Political economy', 'Scientists|Physics', 'Scientists|Chemistry',
  'Scientists|Biology', 'Composers|Ballet', 'Cocktails|Wine', 'Ancient Greece|Ancient Rome',
  'Ancient Greece|Ancient Egypt', 'Ancient Rome|Ancient Egypt', 'Sea life|Rivers and coasts', 'Mountains and ice|Volcanoes and rocks',
  'Mountains and ice|Rivers and coasts', 'Physics|Maths', 'Physics|Chemistry', 'Birds|Trees and woodland',
  'Artists|Composers', 'Authors|Artists', 'Authors|Composers', 'Literature|Shakespeare’s characters', 'Authors|Shakespeare’s characters',
  'Musical terms|Composers', 'Musical terms|Ballet', 'Mythology|Ancient Greece', 'Mythology|Ancient Rome',
  'Mythology|Ancient Egypt', 'Mythology|Astronomy', 'Astronomy|Physics', 'Anatomy|Biology',
  'Cooking|Wine', 'Cooking|Cocktails', 'Explorers|Maps and exploration', 'London|British history', 'London|Architecture',
  'The Bible|Saints', 'The Bible|Christmas', 'Saints|Christmas', 'Rock bands|Musical terms', 'Rock bands|Composers',
  'US cities|Politicians', 'US cities|Explorers', 'US cities|London', 'The Olympics|Ancient Greece', 'Halloween|Mythology', 'Star Wars|Astronomy',
  'Motown|Rock bands', 'Motown|Musical terms', 'Motown|Composers', 'The Lord of the Rings|Star Wars', 'The Lord of the Rings|Literature',
  'The Lord of the Rings|Authors', 'The Lord of the Rings|Mythology', 'Darwin’s favourite words|The Voyage of the Beagle', 'Darwin’s favourite words|Biology', 'Darwin’s favourite words|Scientists',
  'The Voyage of the Beagle|Explorers', 'The Voyage of the Beagle|Maps and exploration', 'The Voyage of the Beagle|Sea life', 'British wildlife|Birds', 'British wildlife|Trees and woodland',
  'British wildlife|Biology', 'British wildlife|Sea life', 'Insects|British wildlife', 'Insects|Biology', 'Insects|Darwin’s favourite words', 'Dinosaurs and fossils|Volcanoes and rocks', 'Dinosaurs and fossils|Biology',
  'Dinosaurs and fossils|Darwin’s favourite words', 'Vancouver|US cities', 'Vancouver|London', 'Vancouver|Explorers', 'Military terms|Ancient Rome',
].flatMap(p => [p, p.split('|').reverse().join('|')]));
// Christmas is only for December and the twelve days after, and Halloween only for October
export const inSeason = (theme, day) => { const d = day.slice(5); return theme == 'Christmas' ? d >= '12-01' || d <= '01-06' : theme == 'Halloween' ? d >= '10-01' && d <= '10-31' : true; };
export const close = (a, b) => CLOSE.has(a + '|' + b);

/* ---------- small tools ---------- */

const DAY = 864e5, add = (day, n) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10), gap = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / DAY;
export const monday = day => add(day, -((new Date(day).getUTCDay() + 6) % 7));
export { add, gap };
function dice(text) {                 // repeatable random numbers from a piece of text
  let h = 1779033703; for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 3432918353) << 13 | h >>> 19;
  return () => { h = h + 0x6D2B79F5 | 0; let t = Math.imul(h ^ h >>> 15, 1 | h); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
export function solve(A, b) {                // plain Gaussian elimination
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) {
    let p = i; for (let k = i + 1; k < n; k++) if (Math.abs(M[k][i]) > Math.abs(M[p][i])) p = k;
    [M[i], M[p]] = [M[p], M[i]];
    for (let k = i + 1; k < n; k++) { const f = M[k][i] / M[i][i]; if (f) for (let j = i; j <= n; j++) M[k][j] -= f * M[i][j]; }
  }
  const x = Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) x[i] = (M[i][n] - M[i].slice(i + 1, n).reduce((a, v, j) => a + v * x[i + 1 + j], 0)) / M[i][i];
  return x;
}

/* ---------- learning ---------- */

// What might make a puzzle hard: my own score for its four hardest steps, the number of starters, the share of squares
// they fill, how uncommon the words are, and how distinctive the most distinctive word's pattern is.
const facts = f => [1, (f.steps - 10.5) / 2.5, f.starters - 2, (f.filled - .2) / .1, (f.rare - .22) / .1, (f.shape - 5) / 2];
const START = [3, .95, 0, 0, 0, 0], FIRM = [3, 6, 10, 10, 10, 10];   // where it starts from, and how much evidence it takes to shift it

// results: [{ player, facts, theme, level (if it was shown), hard (1-5 against its level, or 0), secs }]
export function learn(results) {
  const seen = [], pace = {};
  for (const r of results) (pace[r.player] ??= []).push(Math.log2(r.secs));
  for (const r of results) {
    if (r.hard) seen.push({ ...r, y: absolute(r.hard, r.level), weight: 1 });
    const l = pace[r.player];
    if (l.length >= 4) {              // how long it took, compared with that person's usual
      const m = l.reduce((a, b) => a + b) / l.length, sd = Math.sqrt(l.reduce((a, b) => a + (b - m) ** 2, 0) / l.length) || 1;
      seen.push({ ...r, y: Math.min(5, Math.max(1, 3 + (Math.log2(r.secs) - m) / sd)), weight: .35 });
    }
  }
  const people = [...new Set(seen.map(s => s.player))], themes = [...new Set(seen.map(s => s.theme))], k = START.length, n = k + people.length + themes.length;
  const A = Array.from({ length: n }, () => Array(n).fill(0)), b = Array(n).fill(0);
  for (let i = 0; i < n; i++) A[i][i] = i < k ? FIRM[i] : i < k + people.length ? 3 : 5;
  for (const s of seen) {             // each person has their own idea of "hard", and each theme can be harder or easier than it looks
    const x = Array(n).fill(0); facts(s.facts).forEach((v, i) => x[i] = v); x[k + people.indexOf(s.player)] = 1; x[k + people.length + themes.indexOf(s.theme)] = 1;
    const off = s.y - facts(s.facts).reduce((a, v, i) => a + v * START[i], 0);
    for (let i = 0; i < n; i++) if (x[i]) { b[i] += s.weight * x[i] * off; for (let j = 0; j < n; j++) if (x[j]) A[i][j] += s.weight * x[i] * x[j]; }
  }
  const d = solve(A, b), times = {}; for (const s of seen) if (s.hard && s.weight == 1) times[s.theme] = (times[s.theme] || 0) + 1;
  return { w: START.map((v, i) => v + d[i]), themes: Object.fromEntries(themes.map((t, i) => [t, { by: d[k + people.length + i], ratings: times[t] || 0 }])), ratings: seen.filter(s => s.weight == 1).length, solves: results.length };
}
export const predict = (f, theme, model) => facts(f).reduce((a, v, i) => a + v * model.w[i], 0) + (model.themes[theme]?.by || 0);

/* ---------- picking ---------- */

// pool: puzzles not used yet. past: [{ day, level, theme, words, options }] for what's already been set.
export function plan(days, pool, past, model, effort = 12000) {
  const rnd = dice(days[0] + pool.length), slots = days.flatMap(day => LEVELS.map(level => ({ day, level }))).slice(0, Math.floor(pool.length / 3) * 3), S = slots.length;
  const recent = past.filter(q => q.day < days[0] && gap(q.day, days[0]) < 21), lastLevel = {};
  for (const q of recent) lastLevel[q.theme] = q.level;
  const sets = pool.map(p => new Set(p.words)), shared = (a, words) => { let n = 0; for (const w of words) if (sets[a].has(w)) n++; return n; };

  // the cost of putting puzzle k in slot i, ignoring the rest of the week
  const alone = new Map(), own = (i, k) => {
    const id = i * 1000 + k; if (alone.has(id)) return alone.get(id);
    const s = slots[i], p = pool[k]; let c = 2 * (predict(p.starts[STARTERS[s.level]].facts, p.theme, model) - TARGET[s.level]) ** 2 + (inSeason(p.theme, s.day) ? 0 : 500) + (lastLevel[p.theme] == s.level ? .4 : 0);
    for (const q of recent) { const g = gap(q.day, s.day); if (g < 7) c += pairing(g, p.theme, q.theme, shared(k, q.words)); }
    alone.set(id, c); return c;
  };
  // and of having two puzzles g days apart: no word twice in a day, no related themes on one day or close ones on neighbouring days, themes at least five days apart
  const pairing = (g, a, b, same) => same * (g ? 1.1 : 60) + (a == b ? (g < 5 ? 60 : 1) : g < 2 && related(a, b) ? (g ? close(a, b) ? 20 : 1.2 : 60) : g == 1 && close(a, b) ? 20 : 0);
  const both = new Map(), two = (i, a, j, b) => {
    const g = gap(slots[i].day, slots[j].day), id = a < b ? a * 1000 + b : b * 1000 + a; if (g >= 7) return 0;
    if (!both.has(id)) both.set(id, shared(a, pool[b].words));
    return pairing(g, pool[a].theme, pool[b].theme, both.get(id));
  };
  const share = Object.fromEntries(Object.keys(GROUPS).map(g => [g, S * GROUPS[g].length / THEMES.length]));
  const balance = at => { const n = {}; for (let i = 0; i < S; i++) for (const g of groupsOf[pool[at[i]].theme]) n[g] = (n[g] || 0) + 1; let c = 0; for (const g in share) c += .35 * ((n[g] || 0) - share[g]) ** 2; return c; };
  const around = (at, i) => { let c = own(i, at[i]); for (let j = 0; j < S; j++) if (j != i) c += two(i, at[i], j, at[j]); return c; };

  const order = pool.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  let level = balance(order), now = level; for (let i = 0; i < S; i++) { now += own(i, order[i]); for (let j = 0; j < i; j++) now += two(i, order[i], j, order[j]); }
  let best = now, keep = order.slice(0, S);
  for (let k = 0; k < effort; k++) {          // try swaps, accepting fewer bad ones as time goes on
    const heat = 6 * (1 - k / effort) ** 2 + .02, i = Math.floor(rnd() * S), j = order.length > S && rnd() < .7 ? S + Math.floor(rnd() * (order.length - S)) : Math.floor(rnd() * S);
    if (i == j) continue;
    const part = () => around(order, i) + (j < S ? around(order, j) - two(i, order[i], j, order[j]) : 0), before = part();
    [order[i], order[j]] = [order[j], order[i]];
    const even = balance(order), next = now - before + part() - level + even;
    if (next <= now || rnd() < Math.exp((now - next) / heat)) { now = next; level = even; if (now < best - 1e-9) { best = now; keep = order.slice(0, S); } }
    else [order[i], order[j]] = [order[j], order[i]];
  }
  const week = slots.map((s, i) => ({ ...s, puzzle: pool[keep[i]] })), answers = [...past, ...week.map(s => ({ day: s.day, theme: s.puzzle.theme }))];
  // each theme should be a wrong suspect five times for every time it's the answer, or seeing a rare one would be a clue
  const owed = Object.fromEntries(THEMES.map(t => [t, 3])); for (const q of past) if (q.options) for (const o of q.options) owed[o] += o == q.theme ? 5 : -1;
  return week.map(s => { const options = suspects(s, answers, owed, rnd); for (const o of options) owed[o] += o == s.puzzle.theme ? 5 : -1; return { day: s.day, level: s.level, n: s.puzzle.n, options }; });
}

// Six suspects from six different categories. None of the wrong ones has been an answer in the last few days,
// since anyone could cross those off.
function suspects(slot, answers, owed, rnd) {
  const t = slot.puzzle.theme, stale = c => answers.some(a => a.theme == c && a.day <= slot.day && gap(a.day, slot.day) < 5);
  const draw = list => { const w = list.map(c => Math.exp(Math.max(-8, Math.min(8, owed[c] / 2)))); let r = rnd() * w.reduce((a, b) => a + b, 0); for (let i = 0; i < list.length; i++) if ((r -= w[i]) <= 0) return list[i]; return list.at(-1); };
  let best = null, low = Infinity;
  for (let k = 0; k < 200 && low > 0; k++) {
    const o = [t], bag = THEMES.filter(c => c != t && inSeason(c, slot.day) && !slot.puzzle.avoid.includes(c)); let bad = 0;
    while (o.length < 6) { const good = bag.filter(c => !o.some(x => related(x, c))), from = good.length ? good : bag.filter(c => !o.includes(c)), fresh = from.filter(c => !stale(c)), pick = fresh.length ? fresh : from; if (!good.length) bad += 3; if (!fresh.length) bad++; o.push(draw(pick)); }
    if (bad < low) { low = bad; best = o; }
  }
  for (let i = 5; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [best[i], best[j]] = [best[j], best[i]]; }
  return best;
}
