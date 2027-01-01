// The whole site: front door, today's puzzles, playing, and the family's scores.
// Progress is kept in this browser first and sent to the family's scoreboard when a puzzle is solved.
{
const $ = i => document.getElementById(i), N = 13, STORE = 'codewords-family';
const LEVELS = { gentle: 'Gentle', medium: 'Medium', hard: 'Hard' };
const BASE = { gentle: 5, medium: 8, hard: 12 };
const HARD = ['Too easy', 'Easy', 'About right', 'Hard', 'Brutal'];
const STARTERS = ['No starters', 'One starter', 'Two starters', 'Three starters', 'Four starters'];

/* ---------- what this browser remembers ---------- */

let my = { token: '', player: null, hide: false, states: {}, queue: [], puzzles: null, family: null };
try { my = { ...my, ...JSON.parse(localStorage.getItem(STORE)) }; } catch (e) {}
const keep = () => { try { localStorage.setItem(STORE, JSON.stringify(my)); } catch (e) {} };
const states = () => my.states[my.player.id] ??= {};

const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const count = o => Object.keys(o).length;
const plural = (n, w) => `${n} ${w}${n == 1 ? '' : 's'}`;
const time = t => { const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = t % 60; return h ? `${h} h ${m} min` : m ? `${m} min ${s} s` : `${s} s`; };
const short = t => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => iso(new Date());
const date = (day, o = { weekday: 'long', day: 'numeric', month: 'long' }) => new Date(day + 'T12:00').toLocaleDateString('en-GB', o);
const brief = { weekday: 'short', day: 'numeric', month: 'short' };
const shift = (day, n) => { const d = new Date(day + 'T12:00'); d.setDate(d.getDate() + n); return iso(d); };

const every = () => [...(my.puzzles?.daily || []), ...(my.puzzles?.extras || [])];
const find = id => every().find(q => q.id == id);
const nameOf = q => q.name || LEVELS[q.level];
const fullName = q => q.day ? `${date(q.day, brief)}, ${LEVELS[q.level]}` : q.name;

/* ---------- talking to the scoreboard ---------- */

async function api(what, body) {
  const r = await fetch('api/' + what, {
    method: body ? 'POST' : 'GET', body: body && JSON.stringify(body),
    headers: { ...(body && { 'content-type': 'application/json' }), ...(my.token && { authorization: 'Bearer ' + my.token }) },
  });
  const data = await r.json().catch(() => ({ error: 'The scoreboard isn’t answering' }));
  if (r.status == 401) { my.token = ''; keep(); door(); }
  if (!r.ok) throw Object.assign(new Error(data.error), { status: r.status });
  return data;
}
function send(what, body) { my.queue.push([what, { player: my.player.id, ...body }]); keep(); sync(); }

let busy = false;
async function sync() {               // send anything waiting, then fetch the latest
  if (busy || !my.token) return;
  busy = true;
  try {
    while (my.queue.length) {
      try { await api(...my.queue[0]); }
      catch (e) { if (!e.status || e.status == 401 || e.status >= 500) throw e; }   // a refusal won't change, so don't retry it
      my.queue.shift(); keep();
    }
    [my.puzzles, my.family] = await Promise.all([api('puzzles'), api('family')]);
    keep(); fromOldSite();
    if (my.player && !p) route(true); else if ($('won').open) won();
  } catch (e) { if (!my.puzzles && my.token) $('page').innerHTML = `<div class="door"><h1>Can’t reach the puzzles</h1><p>Check your connection, then try again.</p><button class="btn" onclick="location.reload()">Try again</button></div>`; }
  busy = false;
}

/* ---------- results, points and streaks ---------- */

function results() {                  // everyone's, plus any of mine that haven't been sent yet
  const list = [...(my.family?.results || [])], mine = states();
  for (const id in mine) if (mine[id].rec) {
    const had = list.findIndex(r => r.player == my.player.id && r.puzzle == id), r = { player: my.player.id, puzzle: id, ...mine[id].rec };
    if (had < 0) list.push(r); else list[had] = { ...list[had], hard: r.hard || list[had].hard, ...(!list[had].guesses && (r.misses || 0) >= (list[had].misses || 0) && { guesses: r.guesses || 0, misses: r.misses || 0, themed: r.themed ?? -1 }) };
  }
  return list;
}
function players() {
  const l = [...(my.family?.players || [])];
  if (!l.some(x => x.id == my.player.id)) l.push(my.player);
  return l;
}
const looked = r => Math.max(r.checked || 0, r.wrong || 0);   // letters checked (early results only kept the wrong ones)
const who = id => players().find(x => x.id == id)?.name || 'Someone';
const fastest = (list, id) => { const l = list.filter(r => r.puzzle == id), t = l.filter(r => !r.revealed).map(r => r.secs); return l.length > 1 && t.length ? Math.min(...t) : 0; };
const first = (r, list) => !r.revealed && fastest(list, r.puzzle) == r.secs;
// the quickest to name the theme, counting only people who got it first time, so a wild guess at 0:01 is a gamble
const sharpest = (list, id) => { const l = list.filter(r => r.puzzle == id), t = l.filter(r => r.guesses == 1 && r.themed >= 0).map(r => r.themed); return l.length > 1 && t.length ? Math.min(...t) : -1; };
function parts(r, list) {             // where the points came from
  const q = find(r.puzzle), misses = Math.max(r.misses || 0, (r.guesses || 0) - 1), l = [[BASE[q.level], LEVELS[q.level].toLowerCase() + ' puzzle']];
  if (looked(r)) l.push([-looked(r), `for ${plural(looked(r), 'letter')} checked`]);
  if (r.revealed) l.push([-r.revealed, `for ${plural(r.revealed, 'letter')} revealed`]);
  if (r.guesses) l.push([2, 'for the theme']);
  if (misses) l.push([-misses, `for ${misses} wrong ${misses == 1 ? 'guess' : 'guesses'}`]);
  const low = l.reduce((a, b) => a + b[0], 0); if (low < 0) l.push([-low, 'so it stops at 0']);
  if (r.bare && count(q.given)) l.push([2, 'no starters']);
  if (first(r, list)) l.push([3, 'fastest solve']);
  if (r.guesses == 1 && r.themed >= 0 && sharpest(list, r.puzzle) == r.themed) l.push([2, 'fastest theme']);
  return l;
}
const points = (r, list) => find(r.puzzle) ? parts(r, list).reduce((a, b) => a + b[0], 0) : 0;
// Scores start from here. Until that day the 2026 puzzles score as normal, as practice. From then on they count for nothing.
const START = '2027-01-01', scored = q => !!q?.day && (today() < START || q.day >= START);
function streak(id, list) {
  const days = new Set(list.filter(r => r.player == id && scored(find(r.puzzle))).map(r => find(r.puzzle).day));
  let d = today(), n = 0;
  if (!days.has(d)) d = shift(d, -1);
  while (days.has(d)) { n++; d = shift(d, -1); }
  return n;
}
function league(since) {
  const list = results(), dated = list.filter(r => scored(find(r.puzzle)) && find(r.puzzle).day >= since);
  return players().map(x => {
    const l = dated.filter(r => r.player == x.id);
    return { ...x, solved: l.length, wins: l.filter(r => first(r, list)).length, points: l.reduce((a, r) => a + points(r, list), 0), streak: streak(x.id, list) };
  }).filter(x => x.solved || x.id == my.player.id).sort((a, b) => b.points - a.points);
}
const table = since => `<table><thead><tr><th>Name</th><th>Points</th><th>Solved</th><th>Fastest</th><th>Day streak</th></tr></thead><tbody>${league(since).map(x =>
  `<tr class="${x.id == my.player.id ? 'me' : ''}"><td>${esc(x.name)}</td><td class="big">${x.points}</td><td>${x.solved}</td><td>${x.wins}</td><td>${x.streak}</td></tr>`).join('')}</tbody></table>`;
const monday = () => { const d = new Date(); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return iso(d); };

/* ---------- small pictures ---------- */

const NUM = { C: 7, O: 15, D: 4, E: 21, W: 9, R: 12, S: 18, L: 3, V: 24 };
const tiles = (w, lit = '') => `<span class="tiles" style="--n:${w.length}" aria-hidden="true">${[...w].map(c => `<b class="${lit.includes(c) ? 'd' : ''}"><small>${NUM[c]}</small>${c}</b>`).join('')}</span>`;
const lines = Array.from({ length: N - 1 }, (_, i) => `M${i + 1} 0v${N}M0 ${i + 1}h${N}`).join('');
function mini(q, colour, cls = '') {  // the real grid, small; colour(n) says how to fill number n
  const by = {};
  q.grid.forEach((r, y) => r.forEach((n, x) => { const c = n ? colour(n) : '#160a0f'; if (c) (by[c] ??= []).push(`M${x} ${y}h1v1h-1z`); }));
  return `<svg class="${cls}" viewBox="0 0 ${N} ${N}" aria-hidden="true">${Object.entries(by).map(([c, d]) => `<path fill="${c}" d="${d.join('')}"/>`).join('')}<path fill="none" stroke="#160a0f" stroke-width=".05" d="${lines}"/></svg>`;
}
const found = q => { const s = states()[q.id]; return s?.done ? s.map : { ...(my.hide ? {} : q.given), ...s?.map }; };

/* ---------- pages ---------- */

const show = html => { $('page').innerHTML = html; };

function pageToday() {
  const day = today(), set = my.puzzles.daily.filter(q => q.day == day), list = results();
  const tile = q => {
    const s = states()[q.id], mine = list.find(r => r.player == my.player.id && r.puzzle == q.id), n = s ? count(s.map) - (s.bare ? 0 : count(q.given)) : 0;
    const others = list.filter(r => r.puzzle == q.id && r.player != my.player.id).sort((a, b) => a.secs - b.secs);
    const state = mine ? `Solved in ${time(mine.secs)}, ${plural(points(mine, list), 'point')}` : n > 0 ? `${count(found(q))} of 26 letters` : my.hide && count(q.given) ? 'Starters hidden' : STARTERS[count(q.given)];
    return `<a class="puz" data-level="${q.level}" href="#${q.id}">${mini(q, n => found(q)[n] ? '#ffe34d' : '')}<b>${LEVELS[q.level]}</b><ul><li>${state}</li>${others.slice(0, 4).map(r => `<li>${esc(who(r.player))} ${short(r.secs)}</li>`).join('')}${others.length > 4 ? `<li>and ${others.length - 4} more</li>` : ''}</ul></a>`;
  };
  const did = set.filter(q => list.some(r => r.player == my.player.id && r.puzzle == q.id)), votes = my.family?.votes.filter(v => v.day == day) || [], pick = votes.find(v => v.player == my.player.id)?.puzzle;
  const tally = set.map(q => [q, votes.filter(v => v.puzzle == q.id).length]).filter(t => t[1]);
  show(`<div class="datebar"><h1>${date(day)}</h1></div>
    ${set.length ? `<div id="day">${set.map(tile).join('')}</div>` : `<div class="datebar"><p>There’s no new puzzle today. The last batch ran until ${date(my.puzzles.until)}. There are plenty under <a href="#past">Past</a>.</p></div>`}
    <div class="pad">${catchUp()}${did.length > 1 ? `<section class="block"><h2>Which of today’s was your favourite?</h2>${favourite(day)}${pick ? `<p class="quiet">So far: ${tally.map(([q, n]) => `${LEVELS[q.level]} ${n}`).join(', ')}</p>` : ''}</section>` : ''}
    <section class="block"><h2>This week</h2>${table(monday())}${today() < START ? '<p class="quiet">These are practice scores. Everyone starts again from 0 on 1 January.</p>' : ''}</section></div>`);
}
$('page').addEventListener('click', e => { const b = e.target.closest('.fav button'); if (b) { vote(b.dataset.fav); pageToday(); } });

const solved = id => results().find(r => r.player == my.player.id && r.puzzle == id);
const link = (q, name) => { const r = solved(q.id), n = states()[q.id] && count(states()[q.id].map) > count(q.given); return `<a data-level="${q.level}" class="${r ? 'done' : ''}" href="#${q.id}">${name}<br>${r ? short(r.secs) : n ? 'Started' : ''}</a>`; };
const dayRow = d => `<div class="dayrow"><b>${date(d, brief)}</b>${my.puzzles.daily.filter(q => q.day == d).map(q => link(q, LEVELS[q.level])).join('')}</div>`;
// yesterday's if there's any left to do, and any other day this past week that was missed altogether
function catchUp() {
  const of = d => my.puzzles.daily.filter(q => q.day == d), days = [1, 2, 3, 4, 5, 6, 7].map(n => shift(today(), -n)).filter((d, i) => of(d).length && (i ? d >= START && of(d).every(q => !solved(q.id)) : of(d).some(q => !solved(q.id)))).slice(0, 3);
  return days.length ? `<section class="block"><h2>Catch up</h2><div class="days">${days.map(dayRow).join('')}</div><p class="quiet">${days.every(d => d >= START) ? 'These still earn full points, and count towards your day streak.' : 'These were practice, so they don’t earn points.'} Older ones are under <a href="#past">Past</a>.</p></section>` : '';
}

function pagePast() {
  const days = [...new Set(my.puzzles.daily.map(q => q.day))].filter(d => d < today()).sort().reverse();
  show(`<div class="pad"><section class="block"><h1>Past puzzles</h1>${days.length ? `<div class="days">${days.map(dayRow).join('')}</div>${today() >= START && days.at(-1) < START ? '<p class="quiet">The ones from 2026 were practice, so they don’t earn points.</p>' : ''}` : '<p>Each day’s puzzles move here at midnight.</p>'}</section>
    <section class="block"><h2>The first ten</h2><p>From before the daily puzzles. They don’t earn points.</p><div class="ten">${my.puzzles.extras.map(q => link(q, q.name)).join('')}</div></section></div>`);
}

function lesson() {
  const l = my.family?.learned, and = a => a.map(esc).join(', ').replace(/, ([^,]*)$/, ' and $1');
  return `<section class="block"><h2>How the puzzles are picked</h2><p>Every week the site looks at how hard you all found each puzzle for its level, and how long you took compared with your usual, then picks the next set so that Gentle, Medium and Hard feel right to this family. ${l?.solves ? `This week’s used ${plural(l.solves, 'solve')} and ${plural(l.ratings, 'rating')}.` : 'It’s still going on guesswork, so please rate them.'}${l?.harder.length ? ` Harder for you than it expected: ${and(l.harder)}.` : ''}${l?.easier.length ? ` Easier: ${and(l.easier)}.` : ''} There are enough puzzles to last until ${date(my.puzzles.until)}.</p></section>`;
}
function likes() {                    // what the votes for favourite have in common, and what that suggests
  const l = my.family?.learned?.likes || { votes: 0, need: 20, hints: [] }, low = t => t[0].toLowerCase() + t.slice(1);
  return `<section class="block"><h2>What makes a favourite</h2>${l.votes < l.need ? `<p>Once there are ${l.need} votes for favourite, the site will look for what they have in common every week, and suggest changes. So far it has ${l.votes || 'none'}.</p>`
    : l.hints.length ? `<p>This week’s look at ${l.votes} votes found:</p><ul class="plainlist">${l.hints.map(h => `<li>${esc(h.says)}. <b>Worth trying:</b> ${esc(h.try)}.</li>`).join('')}</ul><p class="quiet">These are only suggestions. Nothing changes unless someone decides to.</p>`
    : `<p>This week’s look at ${l.votes} votes found no clear pattern yet.</p>`}</section>`;
}
// asked once you've solved more than one of a day's puzzles
const favourite = day => {
  const did = my.puzzles.daily.filter(q => q.day == day && results().some(r => r.player == my.player.id && r.puzzle == q.id)), pick = my.family?.votes.find(v => v.day == day && v.player == my.player.id)?.puzzle;
  return did.length > 1 ? `<div class="pick fav">${did.map(q => `<button data-fav="${q.id}" aria-pressed="${q.id == pick}">${LEVELS[q.level]}</button>`).join('')}</div>` : '';
};
function vote(id) {
  const q = find(id); if (my.family) my.family.votes = my.family.votes.filter(v => v.player != my.player.id || v.day != q.day).concat({ player: my.player.id, day: q.day, puzzle: q.id });
  send('vote', { puzzle: q.id });
}
let allTime = false;
function pageFamily() {
  const list = results(), mine = list.filter(r => r.player == my.player.id && scored(find(r.puzzle))).sort((a, b) => find(a.puzzle).day < find(b.puzzle).day ? -1 : 1);
  const avg = l => l.length ? short(Math.round(l.reduce((a, r) => a + r.secs, 0) / l.length)) : '–';
  const rated = every().map(q => [q, list.filter(r => r.puzzle == q.id && r.hard).map(r => r.hard)]).filter(x => x[1].length).map(([q, l]) => [q, l.reduce((a, b) => a + b) / l.length, l.length]).sort((a, b) => b[1] - a[1] || b[2] - a[2]);
  const loved = every().map(q => [q, (my.family?.votes || []).filter(v => v.puzzle == q.id).length]).filter(x => x[1]).sort((a, b) => b[1] - a[1]);
  show(`<div class="pad"><section class="block"><h1>Family table</h1><div class="pick" id="span"><button aria-pressed="${!allTime}">This week</button><button aria-pressed="${allTime}">All time</button></div>${table(allTime ? '' : monday())}
    <p><b>${today() < START ? 'These are practice scores. Everyone starts again from 0 on 1 January.' : 'Scores count from 1 January 2027.'}</b></p>
    <p class="quiet">Gentle is worth 5 points, Medium 8 and Hard 12. Naming the theme adds 2. You lose 1 for each letter you check, right or wrong, 1 for each letter revealed and 1 for each wrong theme, but never go below 0. Checking a finished grid only costs you for the letters that are wrong. Then there are bonuses: 3 for the fastest solve with nothing revealed, 2 for the fastest theme (if you got it first time) and 2 for hiding the starters.</p></section>
    <section class="block"><h2>Your progress</h2>${mine.length ? `<div class="figs"><div><b>${mine.length}</b>solved</div><div><b>${streak(my.player.id, list)}</b>day streak</div>${Object.keys(LEVELS).map(v => `<div><b>${avg(mine.filter(r => find(r.puzzle).level == v))}</b>average, ${v}</div>`).join('')}</div>${mine.length > 2 ? `<svg id="chart" role="img" aria-label="Your solving times, oldest to newest"></svg><div class="keyline">${Object.entries(LEVELS).map(([k, v]) => `<span><i data-level="${k}"></i>${v}</span>`).join('')}</div>` : ''}` : '<p>Solve a daily puzzle and your times will build up here.</p>'}</section>
    ${lesson()}${likes()}${loved.length || rated.length ? `<section class="block"><h2>What everyone thought</h2>${loved.length ? `<p>Best loved: ${loved.slice(0, 3).map(([q, n]) => `<a href="#${q.id}">${esc(fullName(q))}</a> (${plural(n, 'vote')})`).join('; ')}</p>` : ''}${rated.length ? `<p>Hardest for their level: ${rated.slice(0, 3).map(([q, a]) => `<a href="#${q.id}">${esc(fullName(q))}</a> (${HARD[Math.round(a) - 1].toLowerCase()})`).join('; ')}</p>` : ''}</section>` : ''}</div>`);
  $('span').onclick = e => { const b = e.target.closest('button'); if (b) { allTime = b == $('span').lastChild; pageFamily(); } };
  if ($('chart')) chart(mine);
}
function chart(l) {                   // minutes per puzzle, oldest on the left, one line per level
  const s = $('chart'), W = s.clientWidth, H = 240, L = 58, B = 26, top = Math.max(...l.map(r => r.secs)) / 60, stepBy = [1, 2, 5, 10, 20, 30, 60, 120, 300].find(x => top / x <= 5) || 600, max = Math.ceil(top / stepBy) * stepBy;
  const x = i => L + 10 + (W - L - 24) * (l.length > 1 ? i / (l.length - 1) : .5), y = m => H - B - (H - B - 14) * m / max;
  let o = '';
  for (let m = 0; m <= max; m += stepBy) o += `<line x1="${L}" x2="${W}" y1="${y(m)}" y2="${y(m)}" stroke="var(--ink)" stroke-opacity=".2"/><text x="${L - 8}" y="${y(m) + 4}" text-anchor="end">${m} min</text>`;
  o += `<text x="${L}" y="${H - 6}">${date(find(l[0].puzzle).day, { day: 'numeric', month: 'short' })}</text><text x="${W - 4}" y="${H - 6}" text-anchor="end">${date(find(l.at(-1).puzzle).day, { day: 'numeric', month: 'short' })}</text>`;
  for (const v in LEVELS) {
    const pts = l.map((r, i) => [r, i]).filter(([r]) => find(r.puzzle).level == v).map(([r, i]) => [x(i), y(r.secs / 60)]);
    o += `<g data-level="${v}"><polyline fill="none" stroke="var(--bg)" stroke-width="3" points="${pts.map(a => a.join()).join(' ')}"/>${pts.map(a => `<circle cx="${a[0]}" cy="${a[1]}" r="5.5" fill="var(--bg)" stroke="var(--ink)" stroke-width="2"/>`).join('')}</g>`;
  }
  s.setAttribute('viewBox', `0 0 ${W} ${H}`); s.innerHTML = o;
}

function pageMe() {
  show(`<div class="pad" style="max-width:620px"><section class="block"><h1>${esc(my.player.name)}</h1><p>Finished puzzles are saved for the family. Half-finished ones stay on this device.</p></section>
    <section class="block"><h2>Starters</h2><p>Every puzzle has only one solution, even without the letters you’re given. Hiding them earns 2 extra points.</p><div class="pick" id="hide"><button aria-pressed="${!my.hide}">Show the starters</button><button aria-pressed="${my.hide}">Hide the starters</button></div></section>
    <section class="block"><h2>The rules</h2><p>Which words can come up, and what counts for each theme.</p><div class="row"><button class="btn plain" id="fairall">What’s fair game?</button></div></section>
    <section class="block"><h2>The numbers</h2><p>Every solve, time and rating, and what the site knew about each puzzle, as a spreadsheet file. It includes themes, so finish today’s first.</p><div class="row"><button class="btn plain" id="csv">Download everyone’s scores</button></div></section>
    <section class="block"><h2>Not ${esc(my.player.name)}?</h2><div class="row"><button class="btn plain" id="swap">Change player</button></div></section></div>`);
  $('hide').onclick = e => { const b = e.target.closest('button'); if (b) { my.hide = b == $('hide').lastChild; keep(); pageMe(); } };
  $('fairall').onclick = () => fairGame();
  $('csv').onclick = async () => {
    try {
      const rows = await api('export'); if (!rows.length) return void ($('csv').textContent = 'Nothing to download yet');
      const cell = v => { v = String(v ?? ''); if (/^[=+\-@]/.test(v)) v = "'" + v; return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; }, a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob(['\ufeff' + [Object.keys(rows[0]).join(), ...rows.map(r => Object.values(r).map(cell).join())].join('\r\n')], { type: 'text/csv' })); a.download = 'codewords-scores.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch (e) { $('csv').textContent = 'That didn’t work. Try again.'; }
  };
  $('swap').onclick = () => { my.player = null; keep(); names(); };
}

/* ---------- comparing routes ---------- */

function words(q, r) {                // the words in the order they were finished
  const key = atob(q.key).split('').reverse(), map = { ...(r.bare ? {} : q.given) }, all = [], out = [];
  for (const g of [q.grid, q.grid[0].map((_, x) => q.grid.map(row => row[x]))]) for (const row of g) { let c = []; for (const n of [...row, 0]) if (n) c.push(n); else { if (c.length > 1) all.push(c); c = []; } }
  const left = new Set(all);
  for (const [n, c] of r.route) {
    for (const k in map) if (map[k] == c) delete map[k];
    map[n] = c;
    for (const w of left) if (w.every(k => map[k] == key[k - 1])) { left.delete(w); out.push(w.map(k => key[k - 1]).join('')); }
  }
  return out;
}
async function pageRoutes(id) {
  const q = find(id), list = results();
  if (!q) return go('#today');
  show(`<div class="pad"><p>Fetching everyone’s routes…</p></div>`);
  let got;
  try { got = await api(`routes?puzzle=${encodeURIComponent(id)}&player=${my.player.id}`); }
  catch (e) { return show(`<div class="pad"><section class="block"><h1>${esc(fullName(q))}</h1><p>${e.status == 403 ? 'You can compare routes once you’ve solved this one yourself.' : 'The scoreboard isn’t answering. Try again in a moment.'}</p><div class="row"><a class="btn" href="#${id}">Go to the puzzle</a></div></section></div>`); }
  if (location.hash != '#routes-' + id) return;
  const all = got.map(g => ({ ...g, ...list.find(r => r.player == g.player && r.puzzle == id) })).sort((a, b) => a.secs - b.secs);
  const mix = t => { const c = [[255, 227, 77], [240, 96, 90], [91, 42, 134]], a = t < .5 ? 0 : 1, f = t * 2 - a; return `rgb(${c[a].map((v, i) => Math.round(v + (c[a + 1][i] - v) * f))})`; };
  show(`<div class="pad"><section class="block"><h1>${esc(fullName(q))}: the routes</h1><p>Each grid is coloured by when that person filled the square: yellow first, purple last. Starters are white.</p><div class="scale"></div></section><div class="routes">${all.map(r => {
    const last = {}; r.route.forEach(([n], i) => last[n] = i);
    const order = Object.entries(last).sort((a, b) => a[1] - b[1]).map(a => +a[0]), w = words(q, r);
    let before = 0, letters = '';
    for (const n of order) { const [, c, t] = r.route[last[n]]; if (t - before >= 45) letters += `<span>${time(t - before)}</span>`; letters += `<b>${c}</b>`; before = t; }
    return `<article class="route">${mini(q, n => order.includes(n) ? mix(order.length > 1 ? order.indexOf(n) / (order.length - 1) : 0) : '', 'mini')}<h2>${esc(who(r.player))}</h2><p>${time(r.secs)}${scored(q) ? `, ${plural(points(r, list), 'point')}` : ''}</p>${order.length ? `<ol>${w.slice(0, 7).map(x => `<li>${x}</li>`).join('')}</ol><div class="letters">${letters}</div>` : '<p class="quiet">Solved on the old site, which didn’t keep routes.</p>'}</article>`;
  }).join('')}</div><div class="row"><a class="btn" href="#${id}">Back to the puzzle</a><a class="btn plain" href="#today">Today</a></div></div>`);
}

/* ---------- what's fair game ---------- */

// The examples are words that aren't in any puzzle yet, so they give nothing away.
const FAIR = {
  "Anatomy": "Bones, muscles, organs and everyday parts of the body, such as TENDON and SKULL.",
  "Ancient Egypt": "Gods, rulers and places are in, such as OSIRIS. So are ordinary words, such as EMBALM.",
  "Ancient Greece": "Ordinary words, such as TYRANT and HUBRIS, and mythical creatures. No named gods, people or places.",
  "Ancient Rome": "Ordinary words and Roman titles, such as BASILICA and TRIBUNE. No named gods, people or places.",
  "Architecture": "Parts of buildings, types of building and styles, such as BUTTRESS and DORIC. No named buildings or architects.",
  "Artists": "Surnames of painters and sculptors, mostly ones that are ordinary words too, such as PIPER and PALMER.",
  "Astronomy": "Things in the sky and how we describe them, such as PULSAR. Planets, moons, constellations and stars are in, such as SATURN and ORION.",
  "Authors": "Surnames of well-known writers, mostly ones that are ordinary words too, such as BURNS and WELLS.",
  "Ballet": "Steps, clothes, music and people, including the French terms, such as PIROUETTE.",
  "Biology": "Anything from a school or university course, such as OSMOSIS, from molecules up to whole animals.",
  "Birds": "Any bird, plus words to do with birds. British ones come up most, such as CURLEW.",
  "British history": "People, places and battles are in, such as NELSON and AGINCOURT. So are ordinary words, such as MONASTERY.",
  "British wildlife": "Animals, a few wild plants, and where they live, such as STOAT and DRAGONFLY. Mostly not birds, which have their own theme.",
  "Chemistry": "Elements, lab kit and kinds of chemical, such as KRYPTON and ALKALI. No symbols.",
  "Christmas": "Food, decorations, carols and stories, such as TINSEL and WREATH. Reindeer and characters are in, such as VIXEN. It only comes up from December to Twelfth Night.",
  "Cocktails": "Named drinks, ingredients and bar kit, such as MIMOSA and GARNISH.",
  "Composers": "Surnames, mostly ones that are ordinary words too, such as PART (Arvo Pärt) and MONK (Thelonious). Accents are left off.",
  "Cooking": "Techniques, kitchen kit and things you make along the way, such as SIMMER and COLANDER. Not ingredients in general.",
  "Current affairs": "Words you’d hear on the news, such as BALLOT. No named people, parties or countries.",
  "Darwin’s favourite words": "Words that Darwin uses far more than most people do, such as VARIATION and OFFSPRING. They were counted in five of his books: The Voyage of the Beagle, The Origin of Species, The Descent of Man, The Expression of the Emotions, and the one about worms.",
  "Dinosaurs and fossils": "Dinosaurs, other fossils, periods, body parts and the people and tools that dig them up, such as IGUANODON and HERBIVORE.",
  "Explorers": "Surnames of explorers by land, sea, ice and space, mostly ones that are ordinary words too, such as PARK and SCOTT.",
  "Halloween": "Costumes, creatures, games and general spookiness, such as CAULDRON and WITCH. It only comes up in October.",
  "Insects": "Kinds of insect, their body parts and stages, and how they live, such as DRAGONFLY and MAGGOT. No spiders, as they aren’t insects.",
  "Literature": "Genres and technical terms, such as SONNET. Famous characters and one-word titles are in too.",
  "London": "Areas, stations, landmarks and London life, such as CAMDEN and MONUMENT.",
  "Maps and exploration": "Map-reading, ships and travel, such as COMPASS. No named explorers or countries.",
  "Maths": "Shapes, kinds of number and technical terms, such as COSINE. No named mathematicians.",
  "Military terms": "Ranks, units, weapons, kit and tactics, such as COLONEL and BATTALION. No named battles or generals.",
  "Motown": "Singers, groups, songwriters and words from the big song titles, such as MARVIN and SMOKEY. Names are in.",
  "Mountains and ice": "Landforms, weather, wildlife and climbing kit, such as SUMMIT and PITON. No named mountains.",
  "Musical terms": "Notes, tempos, forms and voices, in English and Italian, such as VIVACE and SONATA. No composers or titles.",
  "Mythology": "Gods, heroes, creatures and objects from any mythology, such as MEDUSA and TRIDENT. Names are in.",
  "Philosophers": "Surnames, with ones that are ordinary words too where possible, such as BACON.",
  "Philosophy": "Ideas and schools of thought, with a little Greek and Latin, such as NIHILISM and QUALIA. No named philosophers, but words made from their names count.",
  "Physics": "Particles, forces and kit, such as PENDULUM. Units count even if they’re named after someone, such as KELVIN.",
  "Poker": "Slang counts, so watch for everyday words with a second meaning, such as FLUSH and WHALE.",
  "Political economy": "Money, trade, work and the state, such as TARIFF and MONOPOLY. No named economists or countries.",
  "Politicians": "Surnames from any party, country or century, mostly ones that are ordinary words too, such as HOLT and REEVES.",
  "Psychology": "Feelings, conditions, experiments and parts of the brain, such as ILLUSION. No named psychologists.",
  "Rivers and coasts": "Landforms, boats and things people build by water, such as ESTUARY and SLUICE. No named rivers or seas.",
  "Rock bands": "Bands, without “The” and mostly ones that are ordinary words too, such as EAGLES and MADNESS. Gig words, such as DRUMMER, are in as well.",
  "Saints": "Saints’ names, and things to do with saints, such as PATRICK and SHRINE.",
  "Scientists": "Surnames, mostly ones that are ordinary words or units too, such as BANKS and KELVIN.",
  "Sea life": "Fish, mammals, shellfish, seaweed and their body parts, such as PORPOISE.",
  "Shakespeare’s characters": "First names, surnames, titles and nicknames from any of the plays, mostly ones that are ordinary words too, such as PUCK and PISTOL.",
  "Star Wars": "Characters, planets, kit and film words, such as YODA and SENATE. Names are in.",
  "The Bible": "Books, people, places and things from either Testament, such as PSALM and GOLIATH. Names are in.",
  "The Lord of the Rings": "Characters, places, creatures and objects, such as GANDALF and SHIRE, with a few from The Hobbit. Names are in.",
  "The Olympics": "Sports, equipment, ceremonies, host cities and famous champions, such as ARCHERY and SYDNEY. Summer and winter.",
  "The Voyage of the Beagle": "Places, people, animals and things from Darwin’s book about the trip, such as TORTOISE and PATAGONIA. Names are in.",
  "Trees and woodland": "Kinds of tree, parts of a tree, timber, and what lives in a wood, such as HAWTHORN.",
  "US cities": "Cities and large towns, some of them ordinary words or better known somewhere else, such as MOBILE and SYRACUSE. No abbreviations or two-word names.",
  "Vancouver": "Areas, streets, mountains, wildlife and the weather, such as GASTOWN and CANUCKS. Names are in.",
  "Volcanoes and rocks": "Rocks, minerals, gemstones and eruptions, such as BASALT.",
  "Wine": "Grapes, regional wines, bottles and tasting words, such as MERLOT and CHIANTI.",
};
function fairGame(q) {
  const list = l => `<dl>${l.map(t => `<div><dt>${t}</dt><dd>${FAIR[t]}</dd></div>`).join('')}</dl>`, six = q?.options?.filter(t => FAIR[t]).sort() || [], rest = Object.keys(FAIR).filter(t => !six.includes(t));
  $('rules').innerHTML = `<div class="fair"><h2 id="rulestitle">What’s fair game?</h2>
    <ul><li>Ordinary English words with British spelling, four to nine letters long.</li><li>No abbreviations, hyphens, apostrophes or two-word answers. Accents are left off.</li><li>No word comes up twice on the same day, and the six suspects always come from six different categories.</li><li>Gentle puzzles start you off with three letters, Medium with two and Hard with one. Each has only one answer, checked by computer.</li><li>Plain plurals and past tenses, such as CATS and WALKED, hardly ever come up.</li><li>Proper names only come up where the theme calls for them, such as Explorers, London or Star Wars. The puzzle tells you at the top if it has any, and the notes below say what to expect.</li></ul>
    ${six.length ? `<h3>The six suspects</h3>${list(six)}<details><summary>All the other themes</summary>${list(rest)}</details>` : list(rest)}
    <div class="row"><button class="btn go" id="gotit">Got it</button></div></div>`;
  $('rules').showModal(); $('rules').scrollTop = 0;
}
const notesFor = q => { try { return Object.entries(JSON.parse(decodeURIComponent(atob(q.why)))); } catch (e) { return []; } };
function whyThese() {                 // how each of the green words fits the theme
const list = notesFor(p).sort((a, b) => a[0].localeCompare(b[0])), tiles = w => [...w.toUpperCase()].map(c => `<i>${esc(c)}</i>`).join('');
  $('rules').innerHTML = `<div class="whytop"><div><h2 id="rulestitle">${esc(p.options[THEME])}</h2><p>The ${plural(list.length, 'green word')}</p></div><button id="gotit" aria-label="Close">×</button></div>
    <dl class="why">${list.map(([w, n]) => `<div><dt><span class="sr">${esc(w)}</span><span class="word" aria-hidden="true">${tiles(w)}</span></dt><dd>${esc(n[0].toUpperCase() + n.slice(1))}.</dd></div>`).join('')}</dl>`;
  $('rules').showModal(); $('rules').scrollTop = 0;
}
$('why').addEventListener('click', whyThese);
$('rules').addEventListener('click', e => { if (e.target == $('rules') || e.target.id == 'gotit') $('rules').close(); });
$('fair').addEventListener('click', () => fairGame(p));
$('print').addEventListener('click', () => print());

/* ---------- playing ---------- */

$('title').innerHTML = tiles('CODEWORDS', 'OD');
$('abc').innerHTML = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'].map((r, i) => `<div>${[...r].map(c => `<button data-c="${c}">${c}</button>`).join('')}${i == 2 ? '<button id="del">Delete</button>' : ''}</div>`).join('');

let p = null, KEY, GIVEN, THEME, SPOTS, bare;   // the open puzzle, its answers, its starters and its hidden theme
let map, past, ruled = {}, sure = [], checked = 0, shown, tried, themed, secs, wrong, steps, done, at, rec, note = '', arm = '';

function save() {
  if (!p) return;
  states()[p.id] = { map, shown, tried, themed, secs, wrong, checked, ruled, sure, route: steps, done, at, bare, rec };
  keep();
}
function open(q) {
  p = q; KEY = atob(q.key).split('').reverse();
  [THEME, SPOTS] = q.secret ? JSON.parse(atob(q.secret)) : [null, []]; SPOTS = new Set(SPOTS);
  const s = states()[q.id] || {};
  ({ shown = [], tried = [], themed = -1, secs = 0, wrong = 0, checked = wrong, ruled = {}, sure = [], route: steps = [], done = false, at = null, rec = null } = s);
  map = { ...s.map };
  const begun = steps.length || shown.length;   // once begun, a puzzle stays as it was: with starters or without
  bare = done || begun ? !!s.bare : my.hide;
  GIVEN = bare ? {} : q.given;
  for (const k in q.given) if (bare && !s.bare) delete map[k];
  Object.assign(map, GIVEN);
  past = []; note = ''; arm = '';
  $('name').textContent = nameOf(q);
  $('about').textContent = `${bare && count(q.given) ? 'Starters hidden' : STARTERS[count(q.given)]}. ${q.about}`;
  $('back').textContent = q.day == today() ? 'Today' : 'Past puzzles'; $('back').href = q.day == today() ? '#today' : '#past';
  $('guess').hidden = THEME == null;
  $('grid').innerHTML = q.grid.flatMap((r, y) => r.map((n, x) => n ? `<button data-y="${y}" data-x="${x}" data-n="${n}"><small>${n}</small><span></span></button>` : '<i></i>')).join('');
  $('key').innerHTML = KEY.map((_, i) => `<button data-n="${i + 1}"><small>${i + 1}</small><span></span></button>`).join('');
  draw();
}
const out = k => !!ruled[k]?.includes(map[k]);   // has a check already shown this letter is wrong here?
const num = () => at ? p.grid[at[0]][at[1]] : 0;
const right = () => THEME != null && tried.includes(THEME);
const themes = () => p.options.map((h, i) => `<button data-i="${i}" class="${tried.includes(i) ? (i == THEME ? 'yes' : 'no') : ''}" ${right() || tried.includes(i) ? 'disabled' : ''}>${esc(h)}</button>`).join('');
const hunch = () => right() ? `${p.options[THEME]} it is, on guess ${tried.length}${done ? ', marked in green' : ''}` : tried.length ? `Not ${p.options[tried.at(-1)]}.${scored(p) ? ' Each wrong guess costs a point.' : ' Try again.'}` : scored(p) ? 'What’s the theme? The quickest right answer gets a bonus.' : 'What’s the theme? Guess whenever you like.';

function draw() {
  const n = num(), used = new Set(Object.values(map)), full = count(map) == 26, first = p.grid[0].findIndex(Boolean);
  for (const b of document.querySelectorAll('#grid button,#key button')) {
    const k = +b.dataset.n, cell = b.dataset.y != null, here = cell && at && b.dataset.y == at[0] && b.dataset.x == at[1];
    b.lastChild.textContent = map[k] || '';
    b.className = [k == n && !done && 'same', here && !done && 'here', GIVEN[k] && 'given', done && right() && cell && SPOTS.has(b.dataset.y * N + +b.dataset.x) && 'on', out(k) && 'bad'].filter(Boolean).join(' ');
    b.setAttribute('aria-label', `${cell ? `Row ${+b.dataset.y + 1}, column ${+b.dataset.x + 1}, number` : 'Number'} ${k}, ${map[k] || 'blank'}`);
    if (cell) b.tabIndex = here || (!at && b.dataset.y == 0 && b.dataset.x == first) ? 0 : -1;
  }
  for (const b of document.querySelectorAll('#abc [data-c]')) b.classList.toggle('used', used.has(b.dataset.c));
  $('abc').hidden = done;             // nothing left to type
  if (THEME != null) { $('list').innerHTML = themes(); $('hunch').textContent = hunch(); $('why').hidden = !(done && right() && notesFor(p).length); }
  $('undo').disabled = !past.length || done; $('reveal').disabled = done;
  $('clear').textContent = arm == 'clear' ? 'Sure?' : done ? 'Play again' : 'Clear';
  $('check').textContent = done ? 'See results' : full ? 'Check my answer' : arm == 'check' ? 'Sure?' : 'Check all'; $('check1').disabled = done;
  $('check').classList.toggle('go', full);
  $('clock').textContent = short(secs);
  $('say').textContent = note || (done ? `Solved in ${time(secs)}.` : full ? 'That’s all 26. Check your answer when you’re ready.' : n && out(n) ? `${n} isn’t ${map[n]}. You’ve already checked.` : n ? `${n} is ${map[n] || 'blank'}${GIVEN[n] ? ', given' : map[n] && told(n) ? ', and it’s right' : ''}. ${plural(26 - count(map), 'letter')} to go.` : 'Tap a square, then a letter.');
}
function say(t) { note = t; draw(); }
function change(f) { past.push({ ...map }); if (past.length > 200) past.shift(); f(); note = ''; arm = ''; save(); draw(); }
const log = (n, c) => { if (steps.length < 400) steps.push([n, c, secs]); };
function put(c) {
  const n = num();
  if (done) return;
  if (!n) return say('Pick a square first.');
  if (GIVEN[n]) return say(`${n} is one of the starters.`);
  if (Object.values(GIVEN).includes(c)) return say(`${c} is already given.`);
  if (map[n] == c) return;
  const old = Object.keys(map).find(k => map[k] == c);
  change(() => { if (old) delete map[old]; map[n] = c; log(n, c); });
  if (old && !out(n)) say(`${c} moved from ${old} to ${n}.`);
}
function del() { const n = num(); if (n && map[n] && !GIVEN[n] && !done) change(() => { delete map[n]; }); }
function move(y, x) { at = [y, x]; note = ''; arm = ''; draw(); save(); }
function step(dy, dx) {
  if (!at) return move(0, p.grid[0].findIndex(Boolean));
  let [y, x] = at;
  for (let i = 0; i < N; i++) {
    y = (y + dy + N) % N; x = (x + dx + N) % N;
    if (p.grid[y][x]) { move(y, x); document.querySelector(`#grid [data-y="${y}"][data-x="${x}"]`).focus(); return; }
  }
}
function force(n) { const c = KEY[n - 1]; for (const k in map) if (map[k] == c) delete map[k]; map[n] = c; }

// Finding out about a letter costs a point whether it's right or wrong, but only the first time.
const told = n => out(n) || map[n] == KEY[n - 1] && (sure.includes(+n) || shown.includes(+n));
function test(n, free) {
  if (told(n)) return 0;
  if (map[n] == KEY[n - 1]) sure.push(+n); else { (ruled[n] ??= []).push(map[n]); wrong++; }
  if (!free) checked++;
  return free ? 0 : 1;
}
const pays = () => scored(p) && !rec;    // only the first solve of a daily puzzle is scored
const fee = n => n && pays() ? ` That cost ${plural(n, 'point')}.` : '';
function check() {
  if (done) return won();
  const mine = Object.keys(map).filter(k => !GIVEN[k]), full = count(map) == 26, fresh = mine.filter(k => !told(k)).length;
  const bad = mine.filter(k => map[k] != KEY[k - 1]);
  if (!full && fresh > 1 && pays() && arm != 'check') { arm = 'check'; return say(`Checking ${fresh} letters will cost ${fresh} points. Press again to go ahead.`); }
  arm = '';
  // a finished grid only pays for the letters that turn out wrong
  let cost = 0; if (bad.length || !full) { for (const k of mine) cost += test(k, full && map[k] == KEY[k - 1]); save(); }
  if (bad.length) return say(`${bad.length} of your ${mine.length} ${bad.length == 1 ? 'is' : 'are'} wrong, struck through in red.${fee(cost)}`);
  if (count(map) < 26) return say(mine.length ? `All ${mine.length} right so far.${fee(cost)}` : 'Nothing to check yet.');
  done = true; note = '';
  secs = Math.max(1, secs);
  if (!rec) {                         // the first solve is the one that counts
    rec = { secs, wrong, checked, revealed: shown.length, bare: bare ? 1 : 0, ...themeSoFar(), hard: 0, at: Date.now() };
    save(); send('result', { puzzle: p.id, secs, wrong, checked, revealed: shown.length, bare, route: steps });
    if (tried.length) send('theme', { puzzle: p.id, guesses: rec.guesses, misses: rec.misses, at: rec.themed });
  }
  save(); draw(); won();
}
const themeSoFar = () => ({ guesses: right() ? tried.length : 0, misses: tried.length - (right() ? 1 : 0), themed });
function guess(i) {
  if (right() || tried.includes(i)) return;
  tried.push(i);
  if (right()) themed = secs;
  if (rec && !rec.guesses) { Object.assign(rec, themeSoFar()); send('theme', { puzzle: p.id, guesses: rec.guesses, misses: rec.misses, at: rec.themed }); }
  save(); draw(); if ($('won').open) won();
}

/* ---------- the big moment ---------- */

function won() {
  const d = $('won'), list = results(), r = list.find(r => r.player == my.player.id && r.puzzle == p.id) || rec, solvers = list.filter(r => r.puzzle == p.id).sort((a, b) => a.secs - b.secs);
  const help = [r.revealed && `${plural(r.revealed, 'letter')} revealed`, looked(r) && `${plural(looked(r), 'letter')} checked`].filter(Boolean).join(' and ') || 'no help';
  const quick = sharpest(list, p.id), next = p.day && my.puzzles.daily.find(q => q.day == p.day && !list.some(r => r.player == my.player.id && r.puzzle == q.id));
  d.innerHTML = `<div class="win"><h2 id="wontitle" aria-label="Solved">${tiles('SOLVED')}</h2><p>${time(r.secs)}, with ${help}${r.bare && count(p.given) ? ' and no starters' : ''}.${scored(p) ? ` That’s ${plural(points(r, list), 'point')}.` : ''}</p>${scored(p) ? `<p class="sums">${parts(r, list).map(([n, w], i) => `<span>${i && n > 0 ? '+' : ''}${String(n).replace('-', '−')} ${w}</span>`).join('')}</p>` : ''}</div>
  <div class="more">
    ${THEME != null ? `<section><h3>${right() ? esc(hunch()) : tried.length ? esc(hunch()) : 'So what’s the theme?'}</h3>${right() ? '' : `<div class="themes" id="wonthemes">${themes()}</div>`}${right() && notesFor(p).length ? '<div class="row"><button class="btn plain" data-why>Why these words?</button></div>' : ''}</section>` : ''}
    <section><h3>${p.day ? `How hard was it for a ${LEVELS[p.level]}?` : 'How hard was it?'}</h3><div class="pick" id="rate">${HARD.map((h, i) => `<button data-h="${i + 1}" aria-pressed="${rec?.hard == i + 1}">${h}</button>`).join('')}</div></section>
    ${p.day && favourite(p.day) ? `<section><h3>${p.day == today() ? 'Which of today’s is your favourite?' : 'Which was your favourite that day?'}</h3>${favourite(p.day)}</section>` : ''}
    <section><h3>${solvers.length > 1 ? 'The family so far' : 'You’re the first to solve it'}</h3>${solvers.length > 1 ? `<ol class="rank">${solvers.map(r => `<li><b>${esc(who(r.player))}</b><span>${time(r.secs)}</span>${scored(p) ? `<span>${plural(points(r, list), 'point')}</span>` : '<span></span>'}</li>`).join('')}</ol>${quick >= 0 ? `<p>Quickest to the theme: ${solvers.filter(r => r.guesses == 1 && r.themed == quick).map(r => esc(who(r.player))).join(' and ')}, at ${short(quick)}.</p>` : ''}` : ''}<div class="row"><a class="btn plain" href="#routes-${p.id}">Compare routes</a><button class="btn plain" id="share">Share</button></div></section>
    <div class="row">${next ? `<a class="btn go" href="#${next.id}">Next: ${LEVELS[next.level]}</a>` : `<a class="btn go" href="${$('back').getAttribute('href')}">${$('back').textContent}</a>`}<button class="btn plain" id="shut">Look at the grid</button></div>
  </div>`;
  if (!d.open) d.showModal();
}
$('won').addEventListener('click', async e => {
  const b = e.target.closest('button,a');
  if (e.target == $('won') || b?.id == 'shut' || b?.href) return $('won').close();
  if (b && 'why' in b.dataset) whyThese();
  else if (b?.dataset.i) guess(+b.dataset.i);
  else if (b?.dataset.fav) { vote(b.dataset.fav); won(); }
  else if (b?.dataset.h) { rec.hard = +b.dataset.h; save(); send('rate', { puzzle: p.id, hard: rec.hard }); won(); }
  else if (b?.id == 'share') {
    const text = `Codewords, ${fullName(p)}: ${time(rec.secs)}${rec.revealed ? `, ${rec.revealed} revealed` : looked(rec) ? '' : ', no help'}${rec.guesses ? `, theme on guess ${rec.guesses}` : ''}`, url = location.origin + location.pathname;
    try { if (navigator.share && matchMedia('(pointer:coarse)').matches) await navigator.share({ text, url }); else { await navigator.clipboard.writeText(`${text}\n${url}`); b.textContent = 'Copied'; } } catch (x) {}
  }
});

const press = (id, f) => $(id).addEventListener('click', e => { const b = e.target.closest('button'); if (b && !b.disabled) f(b); });
press('grid', b => move(+b.dataset.y, +b.dataset.x));
press('key', b => { for (let y = 0; y < N; y++) { const x = p.grid[y].indexOf(+b.dataset.n); if (x >= 0) return move(y, x); } });
press('abc', b => b.id == 'del' ? del() : put(b.dataset.c));
press('list', b => guess(+b.dataset.i));
press('check', check);
press('check1', () => {
  const n = num(); arm = '';
  if (!n) return say('Pick the letter you want checked.');
  if (!map[n]) return say(`There’s no letter at ${n} yet.`);
  if (GIVEN[n]) return say(`${n} is one of the starters.`);
  if (out(n)) return say(`${n} isn’t ${map[n]}. You’ve already checked.`);
  const cost = test(n); save();
  say((out(n) ? `No, ${n} isn’t ${map[n]}.` : `Yes, ${n} is ${map[n]}.`) + fee(cost));
});
press('undo', () => { map = past.pop(); shown.forEach(force); note = ''; arm = ''; save(); draw(); });
press('reveal', () => {
  const n = num(); arm = '';
  if (!n) return say('Pick the square you want revealed.');
  if (GIVEN[n]) return say(`${n} is one of the starters.`);
  if (map[n] == KEY[n - 1]) { const cost = test(n); save(); return say(`${n} was already right.${fee(cost)}`); }
  change(() => { force(n); shown.push(n); log(n, KEY[n - 1]); });
  say(`${n} is ${KEY[n - 1]}.${fee(1)}`);
});
press('clear', () => {
  if (arm != 'clear') { arm = 'clear'; return say(done ? 'Press again to play it once more. Your first time still counts.' : 'Press again to clear the grid. The clock keeps going.'); }
  arm = ''; note = ''; past = []; at = null;
  if (done) { done = false; secs = 0; wrong = 0; checked = 0; ruled = {}; sure = []; shown = []; steps = []; bare = my.hide; GIVEN = bare ? {} : p.given; }
  map = { ...GIVEN }; shown.forEach(force); save(); draw();
});

addEventListener('keydown', e => {
  if (!p || $('won').open || $('rules').open || e.metaKey || e.ctrlKey || e.altKey) return;
  const a = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
  if (a) { e.preventDefault(); step(...a); }
  else if (/^[a-z]$/i.test(e.key)) put(e.key.toUpperCase());
  else if (e.key == 'Backspace' || e.key == 'Delete') { e.preventDefault(); del(); }
});
setInterval(() => { if (p && !done && !document.hidden) { secs++; $('clock').textContent = short(secs); if (secs % 5 == 0) save(); } }, 1000);
addEventListener('pagehide', save);
addEventListener('visibilitychange', () => { if (document.hidden) save(); else sync(); });

/* ---------- the front door ---------- */

const only = id => { $('bar').hidden = id != 'page'; $('page').hidden = id == 'play'; $('play').hidden = id != 'play'; };
async function door() {
  p = null; only('door'); delete document.documentElement.dataset.level;
  show('<div class="door"><p>One moment…</p></div>');
  let ready;
  try { ({ ready } = await api('status')); } catch (e) { return show('<div class="door"><h1>Can’t reach the site</h1><p>Check your connection, then reload the page.</p></div>'); }
  show(`<div class="door">${tiles('CODEWORDS', 'OD')}<h1>${ready ? 'Family only' : 'Choose a family password'}</h1><p>${ready ? 'Enter the family password. You’ll only need it once on this device.' : 'You’re the first one here, so you get to pick. Everyone in the family will use the same one. Six characters or more, and don’t reuse one from anywhere else.'}</p>
    <form><label for="pw">Family password</label><input id="pw" type="${ready ? 'password' : 'text'}" autocomplete="${ready ? 'current-password' : 'off'}" autocapitalize="none" required><p class="err" id="err" role="alert"></p><button class="btn go">${ready ? 'Come in' : 'Set the password'}</button></form></div>`);
  $('page').querySelector('form').onsubmit = async e => {
    e.preventDefault(); $('err').textContent = '';
    try { my.token = (await api('enter', { password: $('pw').value, setup: !ready })).token; keep(); }
    catch (x) { $('err').textContent = x.message; if (x.status == 409) setTimeout(door, 1500); return; }
    await start();
  };
}
function names() {
  p = null; only('door'); delete document.documentElement.dataset.level;
  const l = my.family?.players || [];
  show(`<div class="door"><h1>Who’s playing?</h1>${l.length ? `<div class="names">${l.map(x => `<button data-id="${x.id}">${esc(x.name)}</button>`).join('')}</div>` : ''}<form><label for="nm">${l.length ? 'Or add a new name' : 'What’s your name?'}</label><input id="nm" maxlength="20" autocomplete="off" required><p class="err" id="err" role="alert"></p><button class="btn go">Start</button></form></div>`);
  const be = x => { my.player = { id: x.id, name: x.name }; keep(); fromOldSite(); go('#today'); };
  $('page').querySelector('.names')?.addEventListener('click', e => { const b = e.target.closest('button'); if (b) be(l.find(x => x.id == b.dataset.id)); });
  $('page').querySelector('form').onsubmit = async e => {
    e.preventDefault();
    try { const x = await api('player', { name: $('nm').value }); if (!l.some(y => y.id == x.id)) my.family?.players.push(x); be(x); } catch (x) { $('err').textContent = x.message; }
  };
}

/* ---------- bringing progress over from the old address ---------- */

function fromOldSite() {
  let old; try { old = JSON.parse(localStorage.getItem(STORE + '-import')); } catch (e) {}
  if (!old || !my.player || !my.puzzles) return;
  localStorage.removeItem(STORE + '-import');
  const THEMES = ['Ancient Egypt', 'Ancient Greece', 'Ancient Rome', 'Birds', 'Cocktails', 'Current affairs', 'Maps and exploration', 'Mountains and ice', 'Philosophy', 'Poker', 'Political economy', 'Rivers and coasts', 'Sea life', 'Trees and woodland', 'Volcanoes and rocks', 'Wine'];
  for (const q of my.puzzles.extras) {
    const s = old[q.id], now = states()[q.id];
    if (!s?.map || now?.rec || now?.done || (now && count(now.map) >= count(s.map))) continue;   // keep whichever is further on
    const answer = q.secret && JSON.parse(atob(q.secret))[0], tried = (s.tried || []).map(i => q.options?.indexOf(THEMES[i])).filter(i => i >= 0), got = q.secret && tried.includes(answer), guesses = got ? Math.min(6, s.tried.length) : 0;
    const secs = Math.max(1, s.secs | 0), revealed = (s.shown || []).length;
    states()[q.id] = { map: s.map, shown: s.shown || [], tried, secs, wrong: 0, route: [], done: !!s.done, at: s.at || null, bare: !!s.bare, rec: s.done ? { secs, wrong: 0, revealed, bare: s.bare ? 1 : 0, guesses, misses: Math.max(0, guesses - 1), themed: -1, hard: 0, at: Date.now() } : null };
    if (s.done) { my.queue.push(['result', { player: my.player.id, puzzle: q.id, secs, wrong: 0, revealed, bare: !!s.bare, route: [] }]); if (got) my.queue.push(['theme', { player: my.player.id, puzzle: q.id, guesses }]); }
  }
  keep(); setTimeout(sync);
}
if (location.hash.startsWith('#import=')) {
  try { const s = decodeURIComponent(location.hash.slice(8)); JSON.parse(s); localStorage.setItem(STORE + '-import', s); } catch (e) {}
  history.replaceState(null, '', location.pathname);
}

/* ---------- finding the way about ---------- */

function go(h) { if (location.hash == h) route(); else location.hash = h; }
function route(refresh) {
  if (!my.token) return door();
  if (!my.player) return names();
  if (!my.puzzles) return;
  if (!refresh) { save(); $('won').close(); }
  const h = location.hash.slice(1), q = find(h);
  p = null;
  if (q) { only('play'); document.documentElement.dataset.level = q.level; open(q); }
  else {
    only('page'); delete document.documentElement.dataset.level;
    $('who').textContent = my.player.name;
    const page = { past: pagePast, family: pageFamily, me: pageMe }[h] || (h.startsWith('routes-') ? () => refresh || pageRoutes(h.slice(7)) : pageToday);
    for (const a of document.querySelectorAll('#bar nav a')) a.toggleAttribute('aria-current', a.getAttribute('href') == '#' + (h || 'today'));
    page();
  }
  document.title = q ? `${fullName(q)} · Codewords` : 'Codewords';
  if (!refresh) scrollTo(0, 0);
}
async function start() { await sync(); if (my.token) route(); }
addEventListener('hashchange', () => route());
if (my.token && my.player && my.puzzles) route();
if (my.token) start0(); else door();
async function start0() { const had = my.player && my.puzzles; await sync(); if (!had && my.token) route(); }
}
