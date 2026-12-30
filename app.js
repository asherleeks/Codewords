// Plays the puzzles in puzzles.js. No libraries and nothing sent anywhere: progress stays in this browser.
{
const $ = i => document.getElementById(i), N = 13, STORE = 'codewords';
let all = {};                                   // saved state of each puzzle, by id
try { all = JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) {}

let hide = false;                               // solve without the starter letters?
try { hide = localStorage.getItem(STORE + '-hide') == '1'; } catch (e) {}

let p = null, KEY, GIVEN, THEME, SPOTS;         // the open puzzle, its answers, its starters and its hidden theme
let bare = false;                               // is this one being played without its starters?
let map = {}, past = [], bad = new Set(), shown = [], tried = [], left = 0, secs = 0, done = false, at = null, note = '', arm = false;

const save = () => {
  if (!p) return;
  all[p.id] = { map, shown, tried, left, secs, done, at, bare };
  try { localStorage.setItem(STORE, JSON.stringify(all)); } catch (e) {}
};
const count = o => Object.keys(o).length;
const num = () => at ? p.grid[at[0]][at[1]] : 0;
const right = () => THEME != null && tried.includes(THEME);
const time = t => { const m = Math.floor(t / 60), s = t % 60; return m ? `${m} min ${s} s` : `${s} s`; };

const starters = n => ['no starters', 'one starter', 'two starters', 'three starters', 'four starters'][n];
const label = (q, b) => b && count(q.given) ? 'Starters hidden' : `${q.level}, ${starters(count(q.given))}`;
const help = () => bare && count(p.given) ? `, without the starters${shown.length ? ` but with ${shown.length} revealed` : ' or any help'}` : shown.length ? `, with ${shown.length} revealed` : ', with no help';

/* ---------- home ---------- */

$('title').innerHTML = [...'CODEWORDS'].map(c => `<b class="${'OD'.includes(c) ? 'd' : ''}"><small>${{ C: 7, O: 15, D: 4, E: 21, W: 9, R: 12, S: 18 }[c]}</small>${c}</b>`).join('');

// a puzzle in miniature: its real grid, with the letters found so far in yellow
function mini(q, found) {
  const squares = f => q.grid.flatMap((r, y) => r.map((n, x) => f(n) ? `M${x} ${y}h1v1h-1z` : '')).join('');
  const lines = Array.from({ length: N - 1 }, (_, i) => `M${i + 1} 0v${N}M0 ${i + 1}h${N}`).join('');
  return `<svg viewBox="0 0 ${N} ${N}" aria-hidden="true"><path fill="#ffe34d" d="${squares(n => n && found[n])}"/><path fill="none" stroke="#160a0f" stroke-width=".05" d="${lines}"/><path fill="#160a0f" d="${squares(n => !n)}"/></svg>`;
}

function home() {
  $('hide').setAttribute('aria-checked', hide);
  $('wall').innerHTML = PUZZLES.map((q, i) => {
    const s = all[q.id] || {}, mine = { ...s.map };
    if (!s.bare) for (const k in q.given) delete mine[k];
    const found = s.done ? s.map : { ...mine, ...(hide ? {} : q.given) };
    const state = s.done ? `Solved in ${time(s.secs | 0)}` : count(mine) ? `${count(found)} of 26 letters` : label(q, hide);
    return `<a href="#${q.id}" data-p="${i}">${mini(q, found)}<b>${q.name}</b><span>${state}</span></a>`;
  }).join('');
}
$('hide').addEventListener('click', () => {
  hide = !hide;
  try { localStorage.setItem(STORE + '-hide', hide ? '1' : '0'); } catch (e) {}
  home();
});

/* ---------- play ---------- */

$('abc').innerHTML = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'].map((r, i) => `<div>${[...r].map(c => `<button data-c="${c}">${c}</button>`).join('')}${i == 2 ? '<button id="del">Delete</button>' : ''}</div>`).join('');

function open(q) {
  p = q;
  KEY = atob(q.key).split('').reverse();
  [THEME, SPOTS] = q.secret ? JSON.parse(atob(q.secret)) : [null, []];
  SPOTS = new Set(SPOTS);
  const s = all[q.id] || {};
  shown = s.shown || []; tried = s.tried || []; left = s.left | 0; secs = s.secs | 0; done = !!s.done; at = s.at || null;
  map = { ...s.map };
  bare = done ? !!s.bare : hide;
  GIVEN = bare ? {} : q.given;
  if (bare && !s.bare) for (const k in q.given) delete map[k];           // saved with starters: take them out
  if (!bare) for (const k in GIVEN) { for (const o in map) if (map[o] == GIVEN[k]) delete map[o]; map[k] = GIVEN[k]; }
  past = []; bad.clear(); note = ''; arm = false;
  $('name').textContent = q.name;
  $('about').textContent = `${label(q, bare)}. ${q.about}`;
  $('guess').hidden = THEME == null;
  $('grid').innerHTML = q.grid.flatMap((r, y) => r.map((n, x) => n ? `<button data-y="${y}" data-x="${x}" data-n="${n}"><small>${n}</small><span></span></button>` : '<i></i>')).join('');
  $('key').innerHTML = KEY.map((_, i) => `<button data-n="${i + 1}"><small>${i + 1}</small><span></span></button>`).join('');
  const next = PUZZLES[PUZZLES.indexOf(q) + 1];
  $('next').href = next ? '#' + next.id : '#home';
  $('next').textContent = next ? 'Next: ' + next.name : 'All puzzles';
  if (done) finish();
  draw();
}

function draw() {
  const n = num(), used = new Set(Object.values(map)), y = right(), first = p.grid[0].findIndex(Boolean);
  for (const b of document.querySelectorAll('#grid button,#key button')) {
    const k = +b.dataset.n, cell = b.dataset.y != null, here = cell && at && b.dataset.y == at[0] && b.dataset.x == at[1];
    b.lastChild.textContent = map[k] || '';
    b.className = [k == n && 'same', here && 'here', GIVEN[k] && 'given', done && y && cell && SPOTS.has(b.dataset.y * N + +b.dataset.x) && 'on', bad.has(k) && 'bad'].filter(Boolean).join(' ');
    b.setAttribute('aria-label', `${cell ? `Row ${+b.dataset.y + 1}, column ${+b.dataset.x + 1}, number` : 'Number'} ${k}, ${map[k] || 'blank'}`);
    if (cell) b.tabIndex = here || (!at && b.dataset.y == 0 && b.dataset.x == first) ? 0 : -1;
  }
  for (const b of document.querySelectorAll('#abc [data-c]')) b.classList.toggle('used', used.has(b.dataset.c));
  if (THEME != null) {
    $('list').innerHTML = THEMES.map((h, i) => `<button data-i="${i}" id="th${i}" class="${tried.includes(i) ? (i == THEME ? 'yes' : 'no') : ''}" ${y || tried.includes(i) ? 'disabled' : ''}>${h}</button>`).join('');
    $('hunch').textContent = y ? `${THEMES[THEME]} it is, on guess ${tried.length}${left ? ` with ${left} letters still to find` : ''}.${done ? ' Its words are marked in green.' : ''}`
      : tried.length ? `Not ${THEMES[tried[tried.length - 1]]}. ${tried.length} wrong so far.` : 'Guess whenever you like. No theme is used twice.';
  }
  $('undo').disabled = !past.length || done; $('check').disabled = done; $('reveal').disabled = done;
  $('clear').textContent = arm ? 'Sure?' : 'Clear';
  $('say').textContent = note || (n ? `${n} is ${map[n] || 'blank'}${GIVEN[n] ? ', given' : ''}. ${26 - count(map)} letters to go.` : 'Tap a square, then a letter.');
}

function say(t) { note = t; draw(); }
function change(f) {
  past.push({ ...map }); if (past.length > 200) past.shift();
  f(); bad.clear(); note = ''; arm = false; finish(); save(); draw();
}
function finish() {
  if (count(map) < 26) return;
  if (KEY.every((c, i) => map[i + 1] == c)) {
    done = true;
    note = `Solved in ${time(secs)}${help()}.${THEME != null && !right() ? ' Now for the theme.' : ''}`;
  } else note = 'Every number has a letter, but something is wrong. Check shows where.';
}
function put(c) {
  const n = num();
  if (done) return;
  if (!n) return say('Pick a square first.');
  if (GIVEN[n]) return say(`${n} is one of the starters.`);
  if (Object.values(GIVEN).includes(c)) return say(`${c} is already given.`);
  if (map[n] == c) return;
  const old = Object.keys(map).find(k => map[k] == c);
  change(() => { if (old) delete map[old]; map[n] = c; });
  if (old && !done) say(`${c} moved from ${old} to ${n}.`);
}
function del() { const n = num(); if (n && map[n] && !GIVEN[n] && !done) change(() => { delete map[n]; }); }
function go(y, x) { at = [y, x]; note = done ? note : ''; arm = false; draw(); save(); }
function step(dy, dx) {
  if (!at) return go(0, p.grid[0].findIndex(Boolean));
  let [y, x] = at;
  for (let i = 0; i < N; i++) {
    y = (y + dy + N) % N; x = (x + dx + N) % N;
    if (p.grid[y][x]) { go(y, x); document.querySelector(`#grid [data-y="${y}"][data-x="${x}"]`).focus(); return; }
  }
}
function force(n) {                             // put the right letter at n, taking it from anywhere else
  const c = KEY[n - 1];
  for (const k in map) if (map[k] == c) delete map[k];
  map[n] = c;
}

const press = (id, f) => $(id).addEventListener('click', e => { const b = e.target.closest('button'); if (b && !b.disabled) f(b); });
press('grid', b => go(+b.dataset.y, +b.dataset.x));
press('key', b => { for (let y = 0; y < N; y++) { const x = p.grid[y].indexOf(+b.dataset.n); if (x >= 0) return go(y, x); } });
press('abc', b => b.id == 'del' ? del() : put(b.dataset.c));
press('list', b => {
  const i = +b.dataset.i; tried.push(i);
  if (i == THEME) left = 26 - count(map);
  if (done) finish();
  save(); draw();
});
press('undo', () => { map = past.pop(); shown.forEach(force); bad.clear(); note = ''; save(); draw(); });
press('check', () => {
  const mine = Object.keys(map).filter(k => !GIVEN[k]);
  bad = new Set(mine.filter(k => map[k] != KEY[k - 1]).map(Number));
  say(!mine.length ? 'Nothing to check yet.' : bad.size ? `${bad.size} of your ${mine.length} ${bad.size == 1 ? 'is' : 'are'} wrong, struck through in red.` : `All ${mine.length} right so far.`);
});
press('reveal', () => {
  const n = num();
  if (!n) return say('Pick the square you want revealed.');
  if (map[n] == KEY[n - 1]) return say(`${n} is already right.`);
  change(() => { force(n); shown.push(n); });
  if (!done) say(`${n} is ${KEY[n - 1]}.`);
});
press('clear', () => {
  if (!arm) { arm = true; return say('Press again to clear the whole grid.'); }
  arm = false; bare = hide; GIVEN = bare ? {} : p.given; map = { ...GIVEN }; past = []; shown = []; secs = 0; done = false; bad.clear(); note = '';
  $('about').textContent = `${label(p, bare)}. ${p.about}`;
  save(); draw();
});
press('print', () => print());

addEventListener('keydown', e => {
  if (!p || e.metaKey || e.ctrlKey || e.altKey) return;
  const a = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
  if (a) { e.preventDefault(); step(...a); }
  else if (/^[a-z]$/i.test(e.key)) put(e.key.toUpperCase());
  else if (e.key == 'Backspace' || e.key == 'Delete') { e.preventDefault(); del(); }
});
setInterval(() => { if (p && !done && !document.hidden && count(map) > count(GIVEN)) { secs++; if (secs % 5 == 0) save(); } }, 1000);
addEventListener('pagehide', save);

/* ---------- which page: #mystery-3 opens that puzzle, anything else is the list ---------- */

function route() {
  save();
  const q = PUZZLES.find(q => '#' + q.id == location.hash);
  $('home').hidden = !!q; $('play').hidden = !q;
  if (q) { document.documentElement.dataset.p = PUZZLES.indexOf(q); open(q); }
  else { p = null; delete document.documentElement.dataset.p; home(); }
  document.title = q ? `${q.name} · Codewords` : 'Codewords';
  scrollTo(0, 0);
}
addEventListener('hashchange', route);
route();
}
