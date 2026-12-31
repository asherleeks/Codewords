// Hands out the puzzles, one day at a time, and keeps the family's scores.
//
// Everything except "is there a password yet?" and "here is the password" needs the family's token,
// which the browser gets by entering the password once.

import { DurableObject } from 'cloudflare:workers';
import bank from './bank.json';

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
});
const fail = (status, error) => json({ error }, status);

// It is "today" as soon as today has started anywhere, so nobody waits for midnight in London.
const latestDay = () => new Date(Date.now() + 14 * 3600e3).toISOString().slice(0, 10);

const puzzles = new Map(bank.extras.map(p => [p.id, p]));
for (const p of bank.daily) puzzles.set(p.id, p);
const released = id => { const p = puzzles.get(id); return !!p && (!p.day || p.day <= latestDay()); };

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
      const day = latestDay();
      return json({ extras: bank.extras, daily: bank.daily.filter(p => p.day <= day), until: bank.daily.at(-1)?.day });
    }
    if (what == 'family' && !post) return json(await family.everything());
    if (what == 'routes' && !post) {
      const r = await family.routes(url.searchParams.get('puzzle') || '', url.searchParams.get('player') || '');
      return r ? json(r) : fail(403, 'Solve it first');
    }
    if (what == 'player' && post) {
      const r = await family.player(String(body.name || ''));
      return r.id ? json(r) : fail(400, r.error);
    }
    if (['result', 'theme', 'rate', 'vote'].includes(what) && post) {
      if (!released(body.puzzle)) return fail(400, 'No such puzzle');
      const day = puzzles.get(body.puzzle).day || '';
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
    // added later: wrong theme guesses, and the time on the clock when the theme was guessed (-1 if it hasn't been, or isn't known)
    const has = this.sql.exec('SELECT * FROM result LIMIT 0').columnNames;
    if (!has.includes('misses')) this.sql.exec('ALTER TABLE result ADD COLUMN misses INTEGER NOT NULL DEFAULT 0');
    if (!has.includes('themed')) this.sql.exec('ALTER TABLE result ADD COLUMN themed INTEGER NOT NULL DEFAULT -1');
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
      results: this.sql.exec('SELECT player, puzzle, secs, wrong, revealed, bare, guesses, misses, themed, hard, at FROM result ORDER BY at').toArray(),
      votes: this.sql.exec('SELECT player, day, puzzle FROM vote').toArray(),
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
      const good = whole(b.secs, 1, 360000) && whole(b.wrong, 0, 999) && whole(b.revealed, 0, 26) && Array.isArray(b.route) && b.route.length <= 400
        && b.route.every(r => Array.isArray(r) && r.length == 3 && whole(r[0], 1, 26) && /^[A-Z]$/.test(r[1]) && whole(r[2], 0, 360000));
      if (!good) return { error: 'That result doesn’t look right' };
      // the first solve is the one that counts
      this.sql.exec('INSERT OR IGNORE INTO result (player, puzzle, day, secs, wrong, revealed, bare, at, route) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        b.player, b.puzzle, b.day, b.secs, b.wrong, b.revealed, b.bare ? 1 : 0, Date.now(), JSON.stringify(b.route));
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
