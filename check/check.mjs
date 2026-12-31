// Checks every puzzle before the site is updated:
//   - exactly one answer, with its starters and without them, against about 233,000 words
//   - that answer is the one in the key, and every word in it is in the list
//   - the grid is 13 by 13, symmetrical and uses all 26 numbers
//   - three puzzles a day with no missing days, and 3, 2 and 1 starters
// If anything is wrong it says so and stops the update, and the live site stays as it was.

import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const here = new URL('.', import.meta.url), bank = JSON.parse(readFileSync(new URL('../src/bank.json', here)));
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

const wrong = [], STARTERS = { gentle: 3, medium: 2, hard: 1 }, all = [...bank.daily, ...bank.extras];
for (const q of all) {
  const bad = t => wrong.push(`${q.id}: ${t}`), g = q.grid, key = Buffer.from(q.key, 'base64').toString().split('').reverse().join(''), E = entries(g);
  if (g.length != 13 || g.some(r => r.length != 13)) bad('the grid isn’t 13 by 13');
  if (g.some((r, y) => r.some((n, x) => !n != !g[12 - y][12 - x]))) bad('the grid isn’t symmetrical');
  if (new Set(g.flat().filter(Boolean)).size != 26 || new Set(key).size != 26) bad('it doesn’t use all 26 letters once');
  for (const n in q.given) if (key[n - 1] != q.given[n]) bad(`starter ${n} doesn’t match the key`);
  for (const e of E) { const w = e.map(n => key[n - 1]).join(''); if (!known.has(w.toLowerCase())) bad(`${w} isn’t in the word list`); }
  if (q.day && Object.keys(q.given).length != STARTERS[q.level]) bad(`a ${q.level} puzzle should have ${STARTERS[q.level]} starters`);
  if (q.options && (new Set(q.options).size != 6 || !(JSON.parse(Buffer.from(q.secret, 'base64'))[0] in q.options))) bad('the themes aren’t right');
  for (const [how, given] of [['with its starters', q.given], ['without its starters', {}]]) {
    const a = answers(E, given);
    if (a.length != 1) bad(`${a.length || 'no'}${a.length > 2 ? ' or more' : ''} answers ${how}: ${a.slice(0, 2).map(k => E.map(e => e.map(n => k[n - 1]).join('')).filter((w, i) => w != E[i].map(n => key[n - 1]).join('')).join(' ') || 'the right one').join(' / ')}`);
    else if (a[0] != key) bad(`the only answer ${how} isn’t the one in the key`);
  }
}
const days = [...new Set(bank.daily.map(q => q.day))].sort();
for (const d of days) if (bank.daily.filter(q => q.day == d).map(q => q.level).join() != 'gentle,medium,hard') wrong.push(`${d}: should have a gentle, a medium and a hard puzzle`);
for (let i = 1; i < days.length; i++) if (Date.parse(days[i]) - Date.parse(days[i - 1]) != 864e5) wrong.push(`there’s a gap between ${days[i - 1]} and ${days[i]}`);
if (new Set(all.map(q => q.id)).size != all.length) wrong.push('two puzzles share an id');

if (wrong.length) { console.error(`Stopping: ${wrong.length} problem${wrong.length == 1 ? '' : 's'} with the puzzles.\n  ${wrong.join('\n  ')}`); process.exit(1); }
console.log(`All ${all.length} puzzles have exactly one answer, with and without starters. They run to ${days.at(-1)}.`);
