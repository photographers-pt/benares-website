/* ──────────────────────────────────────────────────────────────
   Card numbers, the pass with its QR code, and the door on event nights. Called from club.js (/api/club/*)

   Card: everyone has a number, 1001–9998, given once at random. Black for everyone; metallic for subscribers
   (users.paid, with an optional last day). There is no payment here: an admin marks who pays.

   Event: an admin makes it and opens it by hand. One is open at a time, and it closes by itself after OPEN_HOURS.
   `entry`: all = free event, a ticket for everyone. paid = paid event, a ticket here only for subscribers; whoever paid
   some other way is let in by hand, and then has the ticket too.
   `items`: what the metallic card gets at this event, [{ k, label, metal }]. The black card never gets anything free but the entry.

   QR code: number-minute-signature. It changes every minute and lasts about three, so a screenshot sent to a friend is no use.
   It opens /conta/porta/, which only works for admins and people with `door`.

   uses: one row per entry (item 'in') or thing given. The limit is checked in the same statement that writes the row, and
   the page sends how many it was showing (`had`): two organisers, or a repeated tap, can't give the same drink twice.
   `who` is the signed email, so deleting the account and making it again on the same night doesn't start over.
   ────────────────────────────────────────────────────────────── */
import { json, fail, sign, same } from './club.js';

const FIRST = 1001, LAST = 9998;
const OPEN_HOURS = 18;
const SLOT = 60e3, SLOTS_BACK = 2;

export const PASS_TABLES = [
  `CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY, title TEXT NOT NULL, day TEXT NOT NULL, place TEXT NOT NULL DEFAULT '', entry TEXT NOT NULL DEFAULT 'all', items TEXT NOT NULL DEFAULT '[]', opened_at INTEGER, created_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS uses (id INTEGER PRIMARY KEY AUTOINCREMENT, event_id TEXT NOT NULL, who TEXT NOT NULL, user_id TEXT NOT NULL, item TEXT NOT NULL, at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS uses_who ON uses (event_id, who, item)`,
];
export const USER_COLUMNS = { number: 'INTEGER', paid: 'INTEGER NOT NULL DEFAULT 0', paid_until: 'TEXT', door: 'INTEGER NOT NULL DEFAULT 0' };
export const NUMBER_INDEX = `CREATE UNIQUE INDEX IF NOT EXISTS users_number ON users (number)`;

/* ── numbers and cards ── */

// One statement each, so two people can never get the same one. No number is left: it stays empty
const GIVE = `UPDATE users SET number = (WITH RECURSIVE n(x) AS (SELECT ${FIRST} UNION ALL SELECT x + 1 FROM n WHERE x < ${LAST})
  SELECT x FROM n WHERE x NOT IN (SELECT number FROM users WHERE number IS NOT NULL) ORDER BY random() LIMIT 1) WHERE id = ? AND number IS NULL`;
export async function giveNumber(db, id) {
  await db.prepare(GIVE).bind(id).run();
  return (await db.prepare(`SELECT number FROM users WHERE id = ?`).bind(id).first())?.number ?? null;
}
// Accounts from before there were numbers
export async function giveNumbers(db) {
  const without = (await db.prepare(`SELECT id FROM users WHERE number IS NULL LIMIT 100`).all()).results;
  if (without.length) await db.batch(without.map(u => db.prepare(GIVE).bind(u.id)));
}

const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Lisbon' });      // 2026-12-31
// At an event its own date counts too: a subscription that ends that day lasts the whole night, past midnight
export const isPaid = (u, event) => u.paid === 1 && (!u.paid_until || today() <= u.paid_until || (!!event && event.day <= u.paid_until));
const goodDay = d => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;

// Admins: which card, until when, and whether this person may read passes
export async function setCard(c) {
  const b = c.body, until = String(b.until || '');
  if (until && !goodDay(until)) return fail('invalid_date');
  const row = await c.env.DB.prepare(`UPDATE users SET paid = ?, paid_until = ?, door = ? WHERE id = ? RETURNING id`)
    .bind(b.paid ? 1 : 0, b.paid && until ? until : null, b.door ? 1 : 0, String(b.id || '')).first();
  return row ? json({ ok: true }) : fail('no_user', 404);
}

/* ── events ── */

const since = () => Date.now() - OPEN_HOURS * 3600e3;
const isOpen = e => !!e.opened_at && e.opened_at > since();
const readEvent = e => e && { ...e, entry: e.entry === 'all' ? 'all' : 'paid', items: JSON.parse(e.items) };
export const openNow = async db => readEvent(await db.prepare(`SELECT * FROM events WHERE opened_at > ? ORDER BY opened_at DESC LIMIT 1`).bind(since()).first());

const totals = async (db, id) => Object.fromEntries((await db.prepare(`SELECT item, COUNT(*) AS n FROM uses WHERE event_id = ? GROUP BY item`).bind(id).all()).results.map(r => [r.item, r.n]));

export async function listEvents(db) {
  const [events, uses] = await db.batch([
    db.prepare(`SELECT * FROM events ORDER BY day DESC, created_at DESC LIMIT 200`),
    db.prepare(`SELECT event_id, item, COUNT(*) AS n FROM uses GROUP BY event_id, item`),
  ]);
  return events.results.map(readEvent).map(e => ({
    id: e.id, title: e.title, day: e.day, place: e.place, entry: e.entry, items: e.items, open: isOpen(e),
    totals: Object.fromEntries(uses.results.filter(u => u.event_id === e.id).map(u => [u.item, u.n])),
  }));
}

// Who was let in, and where: for each person, and for the admins. Undoing an entry or deleting the event takes it away
export const attended = async (c, user) => (await c.env.DB.prepare(`SELECT e.title, e.day, e.place FROM uses u JOIN events e ON e.id = u.event_id
  WHERE u.item = 'in' AND (u.user_id = ? OR u.who = ?) ORDER BY e.day DESC, u.at DESC`).bind(user.id, await person(c, user)).all()).results;
export const attendance = async db => (await db.prepare(`SELECT u.event_id AS event, u.user_id AS user, u.at FROM uses u JOIN events e ON e.id = u.event_id
  WHERE u.item = 'in' AND u.user_id != '' ORDER BY e.day DESC, u.at`).all()).results;

const line = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
export async function saveEvent(c) {
  const b = c.body, db = c.env.DB, title = line(b.title, 120), day = String(b.day || '');
  if (!title) return fail('invalid_event');
  if (!goodDay(day)) return fail('invalid_date');
  const entry = b.entry === 'paid' ? 'paid' : 'all', items = [];
  const sent = Array.isArray(b.items) ? b.items.slice(0, 8) : [], kept = sent.map(i => i?.k);
  for (const i of sent) {
    const label = line(i?.label, 40), metal = Number(i?.metal || 0);
    if (!label) continue;
    if (!(Number.isInteger(metal) && metal >= 0 && metal <= 20)) return fail('invalid_amount');
    // The key ties it to what was already given, whatever it is called later. A new one gets it from its name,
    // so taking an offer away and adding it back in the middle of the night doesn't start its count over
    const own = (await sign(c.key, `item|${label.toLowerCase()}`)).slice(0, 8), free = x => !items.some(y => y.k === x);
    const k = /^[0-9a-f]{8}$/.test(i.k) && free(i.k) ? i.k : free(own) && !kept.includes(own) ? own : crypto.randomUUID().slice(0, 8);
    items.push({ k, label, metal });
  }
  const values = [title, day, line(b.place, 120), entry, JSON.stringify(items)];
  if (b.id) {
    const row = await db.prepare(`UPDATE events SET title = ?, day = ?, place = ?, entry = ?, items = ? WHERE id = ? RETURNING id`).bind(...values, String(b.id)).first();
    return row ? json({ ok: true }) : fail('no_event', 404);
  }
  await db.prepare(`INSERT INTO events (title, day, place, entry, items, id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(...values, crypto.randomUUID(), Date.now()).run();
  return json({ ok: true });
}

export async function switchEvent(c) {
  const db = c.env.DB, id = String(c.body.id || '');
  if (!(await db.prepare(`SELECT id FROM events WHERE id = ?`).bind(id).first())) return fail('no_event', 404);
  await db.batch(c.body.open ? [
    db.prepare(`UPDATE events SET opened_at = CASE WHEN id = ? THEN ? END`).bind(id, Date.now()),
    db.prepare(`DELETE FROM uses WHERE user_id = '' AND event_id != ?`).bind(id),          // deleted accounts: only kept for the night
  ] : [db.prepare(`UPDATE events SET opened_at = NULL WHERE id = ?`).bind(id)]);
  return json({ ok: true });
}

export async function deleteEvent(c) {
  const db = c.env.DB, id = String(c.body.id || '');
  await db.batch([db.prepare(`DELETE FROM uses WHERE event_id = ?`).bind(id), db.prepare(`DELETE FROM events WHERE id = ?`).bind(id)]);
  return json({ ok: true });
}

// Part of deleting an account: only the open event keeps its count, without saying whose it was
export const forgetUses = (db, userId) => [
  db.prepare(`DELETE FROM uses WHERE user_id = ? AND event_id NOT IN (SELECT id FROM events WHERE opened_at > ?)`).bind(userId, since()),
  db.prepare(`UPDATE uses SET user_id = '' WHERE user_id = ?`).bind(userId),
];

/* ── one person at the open event ── */

const person = (c, user) => sign(c.key, `who|${user.email.replace(/\+[^@]*@/, '@')}`);      // name+anything@ is the same inbox
const limitOf = (item, paid) => paid ? item.metal : 0;

async function standing(c, event, user) {
  const used = (await c.env.DB.prepare(`SELECT item, COUNT(*) AS n, MAX(at) AS at FROM uses WHERE event_id = ? AND who = ? GROUP BY item`)
    .bind(event.id, await person(c, user)).all()).results;
  const of = k => used.find(u => u.item === k) || { n: 0, at: null }, paid = isPaid(user, event);
  return {
    free: event.entry === 'all' || paid, entered: of('in').at,
    items: event.items.map(i => ({ k: i.k, label: i.label, total: limitOf(i, paid), used: of(i.k).n, at: of(i.k).at })).filter(i => i.total || i.used),
  };
}
const face = e => ({ id: e.id, title: e.title, day: e.day, place: e.place, entry: e.entry });

const mark = async (c, user, slot) => (await sign(c.key, `pass|${user.id}|${user.number}|${slot}`)).slice(0, 20);

export async function myPass(c) {
  const u = c.user, number = u.number ?? await giveNumber(c.env.DB, u.id), event = await openNow(c.env.DB);
  const user = { name: u.name, role: u.role, number, paid: isPaid(u, event), since: new Date(u.created_at).getUTCFullYear() };
  if (!event) return json({ user, event: null });
  const slot = Math.floor(Date.now() / SLOT), now = await standing(c, event, u), ticket = now.free || !!now.entered;
  const code = ticket && number && `${number}-${slot.toString(36)}-${await mark(c, { id: u.id, number }, slot)}`;
  return json({ user, event: face(event), ticket, code, ...now });
}

/* ── the door ── */

export async function doorNow(c) {
  const event = await openNow(c.env.DB);
  return json({ admin: c.user.role === 'admin', event: event && face(event), totals: event && await totals(c.env.DB, event.id) });
}

const byNumber = (db, n) => db.prepare(`SELECT id, email, name, number, paid, paid_until FROM users WHERE number = ?`).bind(n).first();
// Never the email: whoever is at the door doesn't need it
async function show(c, event, user, extra = {}, status = 200) {
  return json({ ...extra, event: face(event), totals: await totals(c.env.DB, event.id),
    person: { number: user.number, name: user.name, paid: isPaid(user, event), ...await standing(c, event, user) } }, status);
}

export async function readPass(c) {
  const event = await openNow(c.env.DB);
  if (!event) return fail('no_open_event', 409);
  if (c.body.code !== undefined) {
    const m = /^(\d{4})-([0-9a-z]{1,8})-([0-9a-f]{20})$/.exec(String(c.body.code));
    if (!m) return fail('not_a_pass');
    const slot = parseInt(m[2], 36), now = Math.floor(Date.now() / SLOT), user = await byNumber(c.env.DB, Number(m[1]));
    if (!user || !same(m[3], await mark(c, user, slot))) return fail('not_a_pass');
    if (slot > now + 1 || slot < now - SLOTS_BACK) return fail('old_pass');
    return show(c, event, user);
  }
  const user = /^\d{4}$/.test(String(c.body.number)) && await byNumber(c.env.DB, Number(c.body.number));
  return user ? show(c, event, user) : fail('no_number', 404);
}

// Shared by giving and undoing: who, what, and how many the page was showing
async function atDoor(c) {
  const b = c.body, event = await openNow(c.env.DB);
  if (!event || event.id !== b.event) return { stop: fail('no_open_event', 409) };
  const user = await byNumber(c.env.DB, Number(b.number)), item = b.item === 'in' ? { k: 'in' } : event.items.find(i => i.k === b.item);
  if (!user) return { stop: fail('no_number', 404) };
  if (!item || !Number.isInteger(b.had) || b.had < 0) return { stop: fail('invalid_request') };
  return { event, user, item: item.k, max: item.k === 'in' ? 1 : limitOf(item, isPaid(user, event)), who: await person(c, user) };
}

export async function giveItem(c) {
  const d = await atDoor(c);
  if (d.stop) return d.stop;
  const row = await c.env.DB.prepare(`INSERT INTO uses (event_id, who, user_id, item, at) SELECT ?1, ?2, ?3, ?4, ?5
    WHERE ?6 < ?7 AND (SELECT COUNT(*) FROM uses WHERE event_id = ?1 AND who = ?2 AND item = ?4) = ?6 RETURNING id`)
    .bind(d.event.id, d.who, d.user.id, d.item, Date.now(), c.body.had, d.max).first();
  return row ? show(c, d.event, d.user, { ok: true }) : show(c, d.event, d.user, { error: 'already_used' }, 409);
}

export async function takeBack(c) {
  const d = await atDoor(c);
  if (d.stop) return d.stop;
  const row = await c.env.DB.prepare(`DELETE FROM uses WHERE id = (SELECT MAX(id) FROM uses WHERE event_id = ?1 AND who = ?2 AND item = ?3)
    AND (SELECT COUNT(*) FROM uses WHERE event_id = ?1 AND who = ?2 AND item = ?3) = ?4 RETURNING id`).bind(d.event.id, d.who, d.item, c.body.had).first();
  return row ? show(c, d.event, d.user, { ok: true }) : show(c, d.event, d.user, { error: 'already_used' }, 409);
}
