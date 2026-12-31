// Checks every puzzle before the site is updated:
//   - exactly one answer, with its starters and without them, against about 233,000 words
//   - that answer is the one in the key, and every word in it is in the list
//   - the grid is 13 by 13, symmetrical and uses all 26 numbers
//   - 3, 2 and 1 starters, and a theme the site knows about
//   - a note in notes.json for every theme word
//   - a rehearsal of every week to come, to make sure the picking follows its own rules
// If anything is wrong it says so and stops the update, and the live site stays as it was.

import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { learn, plan, add, gap, monday, related, close, inSeason, THEMES, SPARE } from '../src/ranker.js';

const here = new URL('.', import.meta.url), bank = JSON.parse(readFileSync(new URL('../src/bank.json', here)));
const notes = JSON.parse(readFileSync(new URL('../src/notes.json', here)));
const list = gunzipSync(readFileSync(new URL('words.txt.gz', here))).toString().split('\n'), known = new Set(list);
const shape = w => { const seen = []; return w.map(c => { let i = seen.indexOf(c); if (i < 0) i = seen.push(c) - 1; return i; }).join(); };
const byShape = new Map();
for (const w of list) { const l = [...w].map(c => 1 << (c.charCodeAt(0) - 97)), s = shape(l); byShape.has(s) ? byShape.get(s).push(l) : byShape.set(s, [l]); }

const entries = g => [g, g[0].map((_, x) => g.map(r => r[x]))].flatMap(G => G.flatMap(row => {
  const out = []; let c = [];
  for (const n of [...row, 0]) if (n) c.push(n); else { if (c.length > 1) out.push(c); c = []; }
  return out;
}));
const ALL = 2 ** 26 - 1, one = m => (m & (m - 1)) == 0, letters = m => { const o = []; for (let i = 0; i < 26; i++) if (m >> i & 1) o.push(1 << i); return o; };

// may[n] is the set of letters number n could still be; fit[i] the words that could still go in entry i
function squeeze(E, may, fit) {
  for (let again = true; again;) {
    again = false;
    const cut = (n, m) => { if ((may[n] & m) != may[n]) { may[n] &= m; again = true; } return may[n]; };
    for (let n = 1; n <= 26; n++) if (one(may[n])) for (let k = 1; k <= 26; k++) if (k != n && !cut(k, ~may[n])) return false;
    for (const l of letters(ALL)) { let at = 0, times = 0; for (let n = 1; n <= 26; n++) if (may[n] & l) { at = n; times++; } if (!times) return false; if (times == 1) cut(at, l); }
    for (let i = 0; i < E.length; i++) {
      const e = E[i], left = fit[i].filter(w => { for (let j = 0; j < e.length; j++) if (!(may[e[j]] & w[j])) return false; return true; });
      if (!left.length) return false;
      if (left.length < fit[i].length) { fit[i] = left; again = true; }
      for (let j = 0; j < e.length; j++) { let m = 0; for (const w of left) m |= w[j]; if (!cut(e[j], m)) return false; }
    }
  }
  return true;
}
function answers(E, given, most = 3) {
  const found = [], start = Array(27).fill(ALL);
  for (const n in given) start[n] = 1 << (given[n].charCodeAt(0) - 65);
  (function go(may, fit) {
    if (found.length >= most || !squeeze(E, may, fit)) return;
    let pick = 0;
    for (let n = 1; n <= 26; n++) if (!one(may[n]) && (!pick || letters(may[n]).length < letters(may[pick]).length)) pick = n;
    if (!pick) return void found.push(may.slice(1).map(m => String.fromCharCode(65 + Math.log2(m))).join(''));
    for (const l of letters(may[pick])) { const m = [...may]; m[pick] = l; go(m, [...fit]); }
  })(start, E.map(e => byShape.get(shape(e)) || []));
  return found;
}

const wrong = [], old = [...bank.daily, ...bank.extras];
function green(q, spots) {            // the words made only of theme squares
  const key = Buffer.from(q.key, 'base64').toString().split('').reverse(), on = new Set(spots), out = [];
  for (const down of [false, true]) for (let a = 0; a < 13; a++) for (let b = 0, w = [];  b <= 13; b++) {
    const y = down ? b : a, x = down ? a : b, n = b < 13 && q.grid[y][x];
    if (n) w.push([key[n - 1], y * 13 + x]); else { if (w.length > 1 && w.every(c => on.has(c[1]))) out.push(w.map(c => c[0]).join('').toLowerCase()); w = []; }
  }
  return out;
}
function explained(id, q, theme, spots) {
  const words = entries(q.grid).map(e => e.map(n => Buffer.from(q.key, 'base64').toString().at(-n)).join('').toLowerCase()), lit = green(q, spots).sort().join(' '), told = words.filter(w => notes[theme]?.[w]).sort().join(' ');
  if (!lit || lit != told) wrong.push(`${id}: the green words are ${lit || 'missing'}, but the notes cover ${told || 'none'}`);
}
function look(id, q, starts, theme) {
  const bad = t => wrong.push(`${id}: ${t}`), g = q.grid, key = Buffer.from(q.key, 'base64').toString().split('').reverse().join(''), E = entries(g);
  if (g.length != 13 || g.some(r => r.length != 13)) bad('the grid isn’t 13 by 13');
  if (g.some((r, y) => r.some((n, x) => !n != !g[12 - y][12 - x]))) bad('the grid isn’t symmetrical');
  if (new Set(g.flat().filter(Boolean)).size != 26 || new Set(key).size != 26) bad('it doesn’t use all 26 letters once');
  const words = E.map(e => e.map(n => key[n - 1]).join(''));
  for (const w of words) if (!known.has(w.toLowerCase())) bad(`${w} isn’t in the word list`);
  if (new Set(words).size != words.length) bad('it has the same word twice');
  if (q.words && [...q.words].sort().join() != words.map(w => w.toLowerCase()).sort().join()) bad('its word list doesn’t match the grid');
  if (theme && !THEMES.includes(theme)) bad(`the site doesn’t know the theme ${theme}`);
  for (const given of [{}, ...starts]) {
    const how = Object.keys(given).length ? `with ${Object.keys(given).length} starters` : 'without starters', a = answers(E, given);
    for (const n in given) if (key[n - 1] != given[n]) bad(`starter ${n} doesn’t match the key`);
    if (a.length != 1) bad(`${a.length || 'no'}${a.length > 2 ? ' or more' : ''} answers ${how}: ${a.slice(0, 2).map(k => E.map(e => e.map(n => k[n - 1]).join('')).filter((w, i) => w != words[i]).join(' ') || 'the right one').join(' / ')}`);
    else if (a[0] != key) bad(`the only answer ${how} isn’t the one in the key`);
  }
}
for (const q of old) { look(q.id, q, [q.given]); if (q.secret) explained(q.id, q, q.theme, JSON.parse(atob(q.secret))[1]); }
for (const p of bank.pool) {
  look(`puzzle ${p.n}`, p, Object.values(p.starts).map(s => s.given), p.theme); explained(`puzzle ${p.n}`, p, p.theme, JSON.parse(atob(p.spots)));
  for (const m of [1, 2, 3]) if (Object.keys(p.starts[m]?.given || {}).length != m) wrong.push(`puzzle ${p.n}: should have a version with ${m} starters`);
}
if (new Set(bank.pool.map(p => p.n)).size != bank.pool.length || new Set(old.map(q => q.id)).size != old.length) wrong.push('two puzzles share a number');

// the rehearsal, with nobody's ratings to go on
let day = add(bank.daily.at(-1).day, 1), stock = [...bank.pool], repeats = []; const fit = () => stock.filter(p => inSeason(p.theme, day));
const past = bank.daily.map(q => ({ day: q.day, level: q.level, theme: q.theme, words: q.words, options: q.options }));
while (fit().length >= 21 + SPARE) {
  const days = []; for (let d = day; d <= add(monday(day), 6); d = add(d, 1)) days.push(d);
  const week = plan(days, stock.filter(p => days.some(d => inSeason(p.theme, d))), past, learn([])).map(s => ({ ...s, ...bank.pool.find(p => p.n == s.n) }));
  for (const s of week) {
    if (!s.options.every(o => inSeason(o, s.day))) wrong.push(`${s.day}: Christmas out of season`);
    if (s.options.length != 6 || !s.options.includes(s.theme)) wrong.push(`${s.day}: the suspects aren’t right`);
    for (const q of [...past, ...week]) if (q != s && q.day <= s.day) {
      const same = q.words.filter(w => s.words.includes(w));
      if (q.day == s.day && same.length) wrong.push(`${s.day}: ${same.join(', ')} twice in a day`);
      if (q.day == s.day && related(q.theme, s.theme)) wrong.push(`${s.day}: ${q.theme} and ${s.theme} on the same day`);
      if (gap(q.day, s.day) == 1 && close(q.theme, s.theme)) wrong.push(`${s.day}: ${q.theme} the day before ${s.theme}`);
      if (q.theme == s.theme && gap(q.day, s.day) < 5) wrong.push(`${s.day}: ${s.theme} again too soon`);
    }
  }
  const all = week.flatMap(s => s.words); repeats.push(all.length - new Set(all).size);
  past.push(...week.map(({ day, level, theme, words, options }) => ({ day, level, theme, words, options })));
  stock = stock.filter(p => !week.some(s => s.n == p.n)); day = add(days.at(-1), 1);
}

if (wrong.length) { console.error(`Stopping: ${wrong.length} problem${wrong.length == 1 ? '' : 's'} with the puzzles.\n  ${wrong.join('\n  ')}`); process.exit(1); }
console.log(`All ${old.length + bank.pool.length} puzzles have exactly one answer, with every set of starters and with none. In rehearsal they last until ${add(day, -1)}, with ${repeats.join(', ')} repeated words in each week.`);
