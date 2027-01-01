// Hands out the puzzles, one day at a time, and keeps the family's scores. Each week it works out what the family
// finds hard (see ranker.js) and picks the next set of puzzles to suit.
//
// Everything except "is there a password yet?" and "here is the password" needs the family's token,
// which the browser gets by entering the password once.

import { DurableObject } from 'cloudflare:workers';
import bank from './bank.json';
import notes from './notes.json';
import { favourites, ENOUGH } from './likes.js';
import { learn, plan, add, monday, LEVELS, STARTERS, SPARE, inSeason } from './ranker.js';

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
});
const fail = (status, error) => json({ error }, status);

// It is "today" as soon as today has started anywhere, so nobody waits for midnight in London.
const latestDay = () => new Date(Date.now() + 14 * 3600e3).toISOString().slice(0, 10);

// bank.daily is the first day, bank.extras the ten from before that, and bank.pool everything the weekly pick draws on
const old = new Map([...bank.extras, ...bank.daily].map(p => [p.id, p])), pool = new Map(bank.pool.map(p => [p.n, p]));
const idOf = s => s.day + '-' + 'abc'[LEVELS.indexOf(s.level)];
function why(p) {                     // how each theme word fits the theme, for the button that appears at the end
  const key = atob(p.key).split('').reverse(), about = notes[p.theme], out = {}; if (!about) return;
  for (const g of [p.grid, p.grid[0].map((_, x) => p.grid.map(r => r[x]))]) for (const r of g) { let w = ''; for (const n of [...r, 0]) if (n) w += key[n - 1]; else { w = w.toLowerCase(); if (Object.hasOwn(about, w)) out[w] = about[w]; w = ''; } }
  return btoa(encodeURIComponent(JSON.stringify(out)));
}
const send = ({ facts, words, theme, ...p }) => ({ ...p, why: why({ ...p, theme }) });   // leave out what would give the game away
const dress = s => {                                          // a puzzle from the pool, made ready for its day
  const p = pool.get(s.n), options = JSON.parse(s.options);
  return { id: idOf(s), day: s.day, level: s.level, about: p.about, options, given: p.starts[STARTERS[s.level]].given, key: p.key, secret: btoa(JSON.stringify([options.indexOf(p.theme), JSON.parse(atob(p.spots))])), grid: p.grid, why: why(p) };
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return fail(404, 'Not found');
    const what = url.pathname.slice(5), post = request.method == 'POST';
    const family = env.FAMILY.get(env.FAMILY.idFromName('family'));

    let body = {};
    if (post) {
      const text = await request.text();
      if (text.length > 20000) return fail(413, 'Too much data');
      try { body = JSON.parse(text); } catch { return fail(400, 'Not JSON'); }
      if (!body || typeof body != 'object' || Array.isArray(body)) return fail(400, 'Not JSON');
    }

    if (what == 'status' && !post) return json({ ready: await family.ready() });
    if (what == 'enter' && post) {
      const r = await family.enter(String(body.password || ''), !!body.setup, request.headers.get('cf-connecting-ip') || '');
      return r.token ? json(r) : fail(r.status, r.error);
    }

    const token = (request.headers.get('authorization') || '').replace(/^Bearer /, '');
    if (!await family.allowed(token)) return fail(401, 'Please enter the family password');

    if (what == 'puzzles' && !post) {
      const day = latestDay(), { rows, until } = await family.timetable(day);
      return json({ extras: bank.extras.map(send), daily: [...bank.daily.filter(p => p.day <= day).map(send), ...rows.map(dress)], until });
    }
    if (what == 'family' && !post) return json(await family.everything());
    if (what == 'export' && !post) return json(await family.table());
    if (what == 'routes' && !post) {
      const r = await family.routes(url.searchParams.get('puzzle') || '', url.searchParams.get('player') || '');
      return r ? json(r) : fail(403, 'Solve it first');
    }
    if (what == 'player' && post) {
      const r = await family.player(String(body.name || ''));
      return r.id ? json(r) : fail(400, r.error);
    }
    if (['result', 'theme', 'rate', 'vote'].includes(what) && post) {
      const id = String(body.puzzle), day = old.has(id) ? old.get(id).day || '' : await family.dayOf(id, latestDay());
      if (day == null || day > latestDay()) return fail(400, 'No such puzzle');
      const r = await family.save(what, { ...body, day });
      return r.ok ? json(r) : fail(400, r.error);
    }
    return fail(404, 'Not found');
  },
};

/* ---------- the family's data ---------- */

const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const random = n => hex(crypto.getRandomValues(new Uint8Array(n)));
async function scramble(password, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.trim().toLowerCase()), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 100000 }, key, 256));
}
const same = (a, b) => { let d = a.length ^ b.length; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i % b.length); return !d; };
const whole = (v, low, high) => Number.isInteger(v) && v >= low && v <= high;

export class Family extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.tries = new Map();
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS setting (name TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS player (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, joined INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS result (
        player TEXT NOT NULL, puzzle TEXT NOT NULL, day TEXT NOT NULL, secs INTEGER NOT NULL, wrong INTEGER NOT NULL, revealed INTEGER NOT NULL,
        bare INTEGER NOT NULL, guesses INTEGER NOT NULL DEFAULT 0, hard INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, route TEXT NOT NULL,
        PRIMARY KEY (player, puzzle));
      CREATE TABLE IF NOT EXISTS vote (player TEXT NOT NULL, day TEXT NOT NULL, puzzle TEXT NOT NULL, PRIMARY KEY (player, day));
    `);
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS schedule (day TEXT NOT NULL, level TEXT NOT NULL, n INTEGER NOT NULL UNIQUE, options TEXT NOT NULL, PRIMARY KEY (day, level));
      CREATE TABLE IF NOT EXISTS lesson (week TEXT PRIMARY KEY, model TEXT NOT NULL);
    `);
    // added later: wrong theme guesses, and the time on the clock when the theme was guessed (-1 if it hasn't been, or isn't known)
    const has = this.sql.exec('SELECT * FROM result LIMIT 0').columnNames;
    if (!has.includes('misses')) this.sql.exec('ALTER TABLE result ADD COLUMN misses INTEGER NOT NULL DEFAULT 0');
    if (!has.includes('checked')) this.sql.exec('ALTER TABLE result ADD COLUMN checked INTEGER NOT NULL DEFAULT 0');   // letters checked, right or wrong
    if (!has.includes('themed')) this.sql.exec('ALTER TABLE result ADD COLUMN themed INTEGER NOT NULL DEFAULT -1');
  }

  /* ---------- the weekly pick ---------- */

  dayOf(id, latest) { const [, day, l] = /^(\d{4}-\d\d-\d\d)-([abc])$/.exec(id) || []; return day && day <= latest && this.sql.exec('SELECT 1 FROM schedule WHERE day = ? AND level = ?', day, LEVELS['abc'.indexOf(l)]).toArray().length ? day : null; }

  async timetable(latest) {
    const last = this.sql.exec('SELECT max(day) AS d FROM schedule').one().d || bank.daily.at(-1).day;
    const count = (day = latest) => { const used = new Set(this.sql.exec('SELECT n FROM schedule').toArray().map(s => s.n)); return bank.pool.filter(p => !used.has(p.n) && inSeason(p.theme, day)).length; };
    if (last < latest && count() >= 21 + SPARE) {
      // if a pick is ever cut off part way, the next try does less work, so the site can't get stuck
      const tries = +(this.setting('pick ' + latest) || 0);
      this.sql.exec('INSERT OR REPLACE INTO setting VALUES (?, ?)', 'pick ' + latest, String(tries + 1)); await this.ctx.storage.sync();
      this.pick(add(last, 1), latest, Math.round(12000 / 4 ** tries));
      this.sql.exec("DELETE FROM setting WHERE name LIKE 'pick %'");
    }
    const end = this.sql.exec('SELECT max(day) AS d FROM schedule').one().d || last, left = count(add(end, 7));      // don't count on Christmas puzzles to fill January
    return { rows: this.sql.exec('SELECT day, level, n, options FROM schedule WHERE day <= ? ORDER BY day, rowid', latest).toArray(), until: add(end, 7 * Math.max(0, Math.floor((left - SPARE) / 21))) };
  }
  pick(from, latest, effort) {        // fill every day from the first empty one to the end of this week
    const days = []; for (let d = from; d <= add(monday(latest), 6); d = add(d, 1)) days.push(d);
    const set = this.sql.exec('SELECT day, level, n, options FROM schedule').toArray(), used = new Set(set.map(s => s.n)), model = { ...learn(this.lessons()), likes: this.likes(add(latest, -2)) };
    const past = [...bank.daily.map(p => ({ day: p.day, level: p.level, theme: p.theme, words: p.words, options: p.options })), ...set.filter(s => pool.has(s.n)).map(s => ({ day: s.day, level: s.level, theme: pool.get(s.n).theme, words: pool.get(s.n).words, options: JSON.parse(s.options) }))];
    const spare = bank.pool.filter(p => !used.has(p.n) && days.some(d => inSeason(p.theme, d)));
    this.ctx.storage.transactionSync(() => {
      for (const s of plan(days, spare, past, model, effort)) this.sql.exec('INSERT INTO schedule VALUES (?, ?, ?, ?)', s.day, s.level, s.n, JSON.stringify(s.options));
      this.sql.exec('INSERT OR REPLACE INTO lesson VALUES (?, ?)', from, JSON.stringify(model));
    });
  }
  lessons() {                         // every solve, with what the ranker needs to know about the puzzle
    const at = new Map(this.sql.exec('SELECT day, level, n FROM schedule').toArray().map(s => [idOf(s), s])), out = [];
    for (const r of this.sql.exec('SELECT player, puzzle, secs, revealed, wrong, bare, hard FROM result ORDER BY at').toArray()) {
      const o = old.get(r.puzzle), s = at.get(r.puzzle), p = s && pool.get(s.n); if (r.bare || (!o && !p)) continue;     // without starters it's a different puzzle
      out.push({ player: r.player, theme: (o || p).theme, level: !o ? s.level : o.day && o.level, facts: o ? o.facts : p.starts[STARTERS[s.level]].facts, hard: r.hard, secs: r.secs + 60 * r.revealed + 30 * r.wrong });
    }
    return out;
  }
  // every favourite, as a choice between the puzzles that person had solved that day. Today's are left out, or what it says could give a theme away.
  likes(until) {
    const info = this.about(), done = {}, usual = {}, mean = l => l.reduce((a, b) => a + b, 0) / l.length;
    for (const r of this.sql.exec('SELECT * FROM result').toArray()) {
      const q = r.day && info(r.puzzle); if (!q) continue;
      const pace = Math.log2(r.secs); (usual[r.player + q.level] ??= []).push(pace);
      (done[r.player + r.day] ??= []).push({ ...q, id: r.puzzle, hard: r.hard, spotted: r.guesses == 1, pace });
    }
    const choices = [];
    for (const v of this.sql.exec('SELECT * FROM vote WHERE day <= ?', until).toArray()) {
      const options = (done[v.player + v.day] || []).map(o => ({ ...o, pace: Math.max(-2, Math.min(2, o.pace - mean(usual[v.player + o.level]))) })), pick = options.findIndex(o => o.id == v.puzzle);
      if (options.length > 1 && pick >= 0) choices.push({ options, pick });
    }
    const { votes, hints } = favourites(choices); return { votes, hints };
  }
  about() {                           // looks up a puzzle by its id, and describes it
    const at = new Map(this.sql.exec('SELECT day, level, n FROM schedule').toArray().map(s => [idOf(s), s]));
    return id => {
      const o = old.get(id), s = at.get(id), p = o || (s && pool.get(s.n)); if (!p?.words) return;
      return { theme: p.theme, level: o ? o.level : s.level, facts: o ? o.facts : p.starts[STARTERS[s.level]].facts, names: /proper names/.test(p.about),
        green: p.words.filter(w => notes[p.theme] && Object.hasOwn(notes[p.theme], w)).length, length: p.words.reduce((a, w) => a + w.length, 0) / p.words.length };
    };
  }
  table() {                           // every solve in one flat list, for anyone who wants to dig into the numbers
    const at = new Map(this.sql.exec('SELECT day, level, n FROM schedule').toArray().map(s => [idOf(s), s])), name = new Map(this.sql.exec('SELECT id, name FROM player').toArray().map(p => [p.id, p.name])), info = this.about();
    const best = new Map(this.sql.exec('SELECT * FROM vote').toArray().map(v => [v.player + v.day, v.puzzle]));
    return this.sql.exec('SELECT * FROM result ORDER BY at').toArray().map(r => {
      const o = old.get(r.puzzle), s = at.get(r.puzzle), p = s && pool.get(s.n), f = r.bare ? {} : o ? o.facts : p?.starts[STARTERS[s.level]].facts || {}, q = info(r.puzzle), fav = r.day && best.get(r.player + r.day);
      return { person: name.get(r.player), puzzle: r.puzzle, level: o ? o.level : s?.level, theme: (o || p)?.theme, rating_for_its_level: r.hard || '', seconds: r.secs, letters_checked: Math.max(r.checked, r.wrong), wrong_letters: r.wrong, revealed: r.revealed, starters_hidden: r.bare, theme_guesses: r.guesses || '', wrong_themes: r.misses, theme_seconds: r.themed < 0 ? '' : r.themed, finished: new Date(r.at).toISOString(), predicted_steps: f.steps ?? '', starters: f.starters ?? '', squares_filled: f.filled ?? '', word_rarity: f.rare ?? '', pattern: f.shape ?? '', theme_words: q?.green ?? '', proper_names: q ? +q.names : '', word_length: q ? +q.length.toFixed(2) : '', favourite: fav ? +(fav == r.puzzle) : '' };
    });
  }
  learned() {                         // for the family page: what's been harder or easier than it looked
    const l = this.sql.exec('SELECT model FROM lesson ORDER BY week DESC LIMIT 1').toArray()[0]; if (!l) return null;
    const m = JSON.parse(l.model), t = Object.entries(m.themes).filter(([, v]) => v.ratings >= 3 && Math.abs(v.by) > .15).sort((a, b) => b[1].by - a[1].by);
    return { ratings: m.ratings, solves: m.solves, harder: t.filter(x => x[1].by > 0).slice(0, 3).map(x => x[0]), easier: t.filter(x => x[1].by < 0).slice(-3).reverse().map(x => x[0]), likes: m.likes && { ...m.likes, need: ENOUGH } };
  }

  setting(name) { return this.sql.exec('SELECT value FROM setting WHERE name = ?', name).toArray()[0]?.value; }
  ready() { return !!this.setting('password'); }
  allowed(token) { const t = this.setting('token'); return !!t && !!token && same(String(token), t); }

  async enter(password, setup, from) {
    // ten wrong guesses, then a ten-minute wait
    const now = Date.now(), t = this.tries.get(from);
    if (t && now - t.since > 600e3) this.tries.delete(from);
    if ((this.tries.get(from)?.n || 0) >= 10) return { status: 429, error: 'Too many tries. Wait ten minutes.' };

    if (!this.ready()) {
      if (!setup) return { status: 409, error: 'No password has been chosen yet' };
      if (password.trim().length < 6) return { status: 400, error: 'Please use at least six characters' };
      const salt = random(16), hash = await scramble(password, salt), token = random(32);
      if (this.ready()) return { status: 409, error: 'Someone has just chosen a password. Enter that one.' };
      for (const [k, v] of [['salt', salt], ['password', hash], ['token', token]]) this.sql.exec('INSERT INTO setting VALUES (?, ?)', k, v);
      return { token };
    }
    if (same(await scramble(password, this.setting('salt')), this.setting('password'))) { this.tries.delete(from); return { token: this.setting('token') }; }
    const had = this.tries.get(from) || { n: 0, since: now };
    this.tries.set(from, { n: had.n + 1, since: had.since });
    return { status: 403, error: 'That isn’t the family password' };
  }

  player(name) {
    name = name.replace(/\s+/g, ' ').trim();
    if (!name || name.length > 20) return { error: 'A name of up to 20 letters, please' };
    const old = this.sql.exec('SELECT id, name FROM player WHERE name = ?', name).toArray()[0];
    if (old) return old;
    if (this.sql.exec('SELECT count(*) AS n FROM player').one().n >= 40) return { error: 'That’s a very big family. The list is full.' };
    const id = random(6);
    this.sql.exec('INSERT INTO player VALUES (?, ?, ?)', id, name, Date.now());
    return { id, name };
  }

  everything() {
    return {
      players: this.sql.exec('SELECT id, name FROM player ORDER BY joined').toArray(),
      results: this.sql.exec('SELECT player, puzzle, secs, wrong, checked, revealed, bare, guesses, misses, themed, hard, at FROM result ORDER BY at').toArray(),
      votes: this.sql.exec('SELECT player, day, puzzle FROM vote').toArray(),
      learned: this.learned(),
    };
  }

  routes(puzzle, player) {   // only for people who have solved it, since a route gives the answers away
    if (!this.solved(player, puzzle)) return null;
    return this.sql.exec('SELECT player, route FROM result WHERE puzzle = ?', puzzle).toArray().map(r => ({ player: r.player, route: JSON.parse(r.route) }));
  }

  solved(player, puzzle) { return this.sql.exec('SELECT 1 FROM result WHERE player = ? AND puzzle = ?', String(player), String(puzzle)).toArray().length > 0; }

  save(what, b) {
    if (!this.sql.exec('SELECT 1 FROM player WHERE id = ?', String(b.player || '')).toArray().length) return { error: 'Who are you?' };
    if (what == 'result') {
      const good = whole(b.secs, 1, 360000) && whole(b.wrong, 0, 999) && whole(b.checked ?? b.wrong, 0, 999) && whole(b.revealed, 0, 26) && Array.isArray(b.route) && b.route.length <= 400
        && b.route.every(r => Array.isArray(r) && r.length == 3 && whole(r[0], 1, 26) && /^[A-Z]$/.test(r[1]) && whole(r[2], 0, 360000));
      if (!good) return { error: 'That result doesn’t look right' };
      // the first solve is the one that counts
      this.sql.exec('INSERT OR IGNORE INTO result (player, puzzle, day, secs, wrong, checked, revealed, bare, at, route) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        b.player, b.puzzle, b.day, b.secs, b.wrong, b.checked ?? b.wrong, b.revealed, b.bare ? 1 : 0, Date.now(), JSON.stringify(b.route));
    } else if (!this.solved(b.player, b.puzzle)) return { error: 'Solve it first' };
    else if (what == 'theme') {
      // guesses is 0 until the theme is right, then how many it took
      const misses = b.misses ?? b.guesses - 1, at = b.at ?? -1;
      if (!whole(misses, 0, 5) || !whole(at, -1, 360000) || (b.guesses !== 0 && b.guesses !== misses + 1)) return { error: 'That guess doesn’t look right' };
      this.sql.exec('UPDATE result SET guesses = ?, misses = ?, themed = ? WHERE player = ? AND puzzle = ? AND guesses = 0 AND misses <= ?', b.guesses, misses, at, b.player, b.puzzle, misses);
    } else if (what == 'rate') {
      if (!whole(b.hard, 1, 5)) return { error: 'That rating doesn’t look right' };
      this.sql.exec('UPDATE result SET hard = ? WHERE player = ? AND puzzle = ?', b.hard, b.player, b.puzzle);
    } else if (what == 'vote') {
      if (!b.day) return { error: 'Only daily puzzles have a favourite' };
      this.sql.exec('INSERT OR REPLACE INTO vote VALUES (?, ?, ?)', b.player, b.day, b.puzzle);
    }
    return { ok: true };
  }
}
