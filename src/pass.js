/* ──────────────────────────────────────────────────────────────
   Card numbers, the pass with its QR code, and the door on event nights. Called from club.js (/api/club/*)

   Card: everyone has a number, 1001–9998, given once at random. Black for everyone; metallic for subscribers
   (users.paid, with an optional last day). There is no payment here: an admin marks who pays.

   Event: an admin makes it and opens it by hand. One is open at a time, and it closes by itself after OPEN_HOURS.
   `entry`: all = free event, a ticket for everyone. paid = paid event, a ticket for subscribers and for whoever got one here
   (`tickets`); whoever paid some other way is let in by hand, and then has the ticket too.
   `shown`: it is in the public Eventos page, and tickets can be taken before the day. `price` in cents.
   `test`: a rehearsal. ONLY there can a paid ticket be got, with a pretend payment that charges nothing: a real paid event
   can't be bought until there is a real payment. Tickets got that way (kind 'test') stop counting if the event stops being a test.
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
const MONTH = 450;                       // the subscription, in cents a month. Only shown: nobody can pay it yet
const SLOT = 60e3, SLOTS_BACK = 2;

export const PASS_TABLES = [
  `CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY, title TEXT NOT NULL, day TEXT NOT NULL, place TEXT NOT NULL DEFAULT '', entry TEXT NOT NULL DEFAULT 'all', items TEXT NOT NULL DEFAULT '[]', opened_at INTEGER, created_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS uses (id INTEGER PRIMARY KEY AUTOINCREMENT, event_id TEXT NOT NULL, who TEXT NOT NULL, user_id TEXT NOT NULL, item TEXT NOT NULL, at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS uses_who ON uses (event_id, who, item)`,
  `CREATE TABLE IF NOT EXISTS tickets (event_id TEXT NOT NULL, who TEXT NOT NULL, user_id TEXT NOT NULL, kind TEXT NOT NULL, price INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, PRIMARY KEY (event_id, who))`,
];
export const USER_COLUMNS = { number: 'INTEGER', paid: 'INTEGER NOT NULL DEFAULT 0', paid_until: 'TEXT', door: 'INTEGER NOT NULL DEFAULT 0' };
export const EVENT_COLUMNS = { time: `TEXT NOT NULL DEFAULT ''`, price: 'INTEGER', shown: 'INTEGER NOT NULL DEFAULT 0', test: 'INTEGER NOT NULL DEFAULT 0' };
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
// To enter, only the event's date counts: a subscription that ends before it doesn't cover it
const covers = (u, event) => u.paid === 1 && (!u.paid_until || event.day <= u.paid_until);
// Subscribes today, but only until before the event: may take the ticket already, and it is good if the subscription is renewed in time
const ahead = (u, event) => event.entry === 'paid' && !isOpen(event) && !covers(u, event) && isPaid(u);
const goodDay = d => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;

// Admins: which card, until when, and whether this person may read passes
export async function setCard(c) {
  const b = c.body, until = String(b.until || '');
  if (until && !goodDay(until)) return fail('invalid_date');
  // `was`: what the page was showing, here and in saveEvent, so an old tab can't undo another admin's change
  const db = c.env.DB, was = b.was || {}, id = String(b.id || '');
  const row = await db.prepare(`UPDATE users SET paid = ?, paid_until = ?, door = ? WHERE id = ? AND paid = ? AND paid_until IS ? AND door = ? RETURNING id`)
    .bind(b.paid ? 1 : 0, b.paid && until ? until : null, b.door ? 1 : 0, id, was.paid ? 1 : 0, was.until || null, was.door ? 1 : 0).first();
  if (row) return json({ ok: true });
  return await db.prepare(`SELECT id FROM users WHERE id = ?`).bind(id).first() ? fail('changed', 409) : fail('no_user', 404);
}

/* ── events ── */

const since = () => Date.now() - OPEN_HOURS * 3600e3;
const isOpen = e => !!e.opened_at && e.opened_at > since();
const readEvent = e => e && { ...e, entry: e.entry === 'all' ? 'all' : 'paid', items: JSON.parse(e.items) };
export const openNow = async db => readEvent(await db.prepare(`SELECT * FROM events WHERE opened_at > ? ORDER BY opened_at DESC LIMIT 1`).bind(since()).first());

const totals = async (db, id) => Object.fromEntries((await db.prepare(`SELECT item, COUNT(*) AS n FROM uses WHERE event_id = ? GROUP BY item`).bind(id).all()).results.map(r => [r.item, r.n]));

export async function listEvents(db) {
  const [events, uses, tickets] = await db.batch([
    db.prepare(`SELECT * FROM events ORDER BY day DESC, time DESC, created_at DESC LIMIT 200`),
    db.prepare(`SELECT event_id, item, COUNT(*) AS n FROM uses GROUP BY event_id, item`),
    db.prepare(`SELECT t.event_id, t.kind, u.paid, u.paid_until FROM tickets t LEFT JOIN users u ON u.id = t.user_id`),
  ]);
  return events.results.map(readEvent).map(e => ({
    id: e.id, title: e.title, day: e.day, place: e.place, entry: e.entry, items: e.items, open: isOpen(e),
    time: e.time, price: e.price, shown: !!e.shown, test: !!e.test, tickets: tickets.results.filter(t => t.event_id === e.id && ((e.day < today() && !isOpen(e)) || holds(e, t, t))).length,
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
  const time = String(b.time || ''), price = entry === 'paid' && b.price != null && b.price !== '' ? Number(b.price) : null;
  if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return fail('invalid_date');
  if (price !== null && !(Number.isInteger(price) && price >= 100 && price <= 50000)) return fail('invalid_ticket_price');
  const values = [title, day, line(b.place, 120), entry, JSON.stringify(items), time, price, b.shown ? 1 : 0, b.test ? 1 : 0];
  if (b.id) {
    const id = String(b.id), was = b.was || {};
    // people who have a ticket and would be left without it: the admin has to say yes to that
    const old = readEvent(await db.prepare(`SELECT * FROM events WHERE id = ?`).bind(id).first());
    if (old && b.sure !== true) {
      const have = (await db.prepare(`SELECT t.kind, u.paid, u.paid_until FROM tickets t LEFT JOIN users u ON u.id = t.user_id WHERE t.event_id = ?`).bind(id).all()).results;
      const n = have.filter(t => holds(old, t, t) && !holds({ ...old, entry, day, test: b.test ? 1 : 0 }, t, t)).length;
      if (n) return json({ error: 'tickets_lost', n }, 409);
    }
    const row = await db.prepare(`UPDATE events SET title = ?, day = ?, place = ?, entry = ?, items = ?, time = ?, price = ?, shown = ?, test = ?
      WHERE id = ? AND title = ? AND day = ? AND place = ? AND (entry = 'all') = ? AND items = ? AND time = ? AND price IS ? AND shown = ? AND test = ? RETURNING id`)
      .bind(...values, id, String(was.title), String(was.day), String(was.place ?? ''), was.entry === 'all' ? 1 : 0, JSON.stringify(was.items ?? []), String(was.time ?? ''), was.price ?? null, was.shown ? 1 : 0, was.test ? 1 : 0).first();
    if (row) return json({ ok: true });
    return await db.prepare(`SELECT id FROM events WHERE id = ?`).bind(id).first() ? fail('changed', 409) : fail('no_event', 404);
  }
  await db.prepare(`INSERT INTO events (title, day, place, entry, items, time, price, shown, test, id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(...values, crypto.randomUUID(), Date.now()).run();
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
  await db.batch([db.prepare(`DELETE FROM uses WHERE event_id = ?`).bind(id), db.prepare(`DELETE FROM tickets WHERE event_id = ?`).bind(id), db.prepare(`DELETE FROM events WHERE id = ?`).bind(id)]);
  return json({ ok: true });
}

// Part of deleting an account: only the open event keeps its count, without saying whose it was
export const forgetUses = (db, userId) => [
  db.prepare(`DELETE FROM uses WHERE user_id = ? AND event_id NOT IN (SELECT id FROM events WHERE opened_at > ?)`).bind(userId, since()),
  db.prepare(`UPDATE uses SET user_id = '' WHERE user_id = ?`).bind(userId),
  db.prepare(`DELETE FROM tickets WHERE user_id = ?`).bind(userId),
];

/* ── one person at the open event ── */

const person = (c, user) => sign(c.key, `who|${user.email.replace(/\+[^@]*@/, '@')}`);      // name+anything@ is the same inbox
const limitOf = (item, paid) => paid ? item.metal : 0;

// A ticket that cost nothing is good only while the reason holds: the event is still free, or the person still subscribes
const counts = (event, ticket, user) => !!ticket && (ticket.kind === 'test' ? !!event.test : ticket.kind !== 'free' || event.entry === 'all' || covers(user, event));
// Before the day it is still theirs while the subscription can be renewed, also when it has already ended. It opens no door: that is counts()
const waits = (event, ticket, user) => ticket?.kind === 'free' && event.entry === 'paid' && !isOpen(event) && user.paid === 1 && !covers(user, event);
const holds = (event, ticket, user) => counts(event, ticket, user) || waits(event, ticket, user);
async function standing(c, event, user) {
  const db = c.env.DB, who = await person(c, user);
  const [uses, tickets] = await db.batch([
    db.prepare(`SELECT item, COUNT(*) AS n, MAX(at) AS at FROM uses WHERE event_id = ? AND who = ? GROUP BY item`).bind(event.id, who),
    db.prepare(`SELECT kind FROM tickets WHERE event_id = ? AND who = ?`).bind(event.id, who),
  ]);
  const used = uses.results, bought = counts(event, tickets.results[0], user);
  const of = k => used.find(u => u.item === k) || { n: 0, at: null }, paid = covers(user, event);
  return {
    free: event.entry === 'all' || paid || bought, bought, entered: of('in').at,
    items: event.items.map(i => ({ k: i.k, label: i.label, total: limitOf(i, paid), used: of(i.k).n, at: of(i.k).at })).filter(i => i.total || i.used),
  };
}
const face = e => ({ id: e.id, title: e.title, day: e.day, time: e.time, place: e.place, entry: e.entry, price: e.entry === 'paid' ? e.price : null, test: !!e.test });

/* ── tickets before the day ── */

const PUBLIC = `SELECT * FROM events WHERE shown = 1 AND (day >= ? OR opened_at > ?) ORDER BY day, time, created_at LIMIT 100`;
const mine = async (c, user) => user ? (await c.env.DB.prepare(`SELECT event_id, kind FROM tickets WHERE who = ?`).bind(await person(c, user)).all()).results : [];

// The day the subscription ends, if this ticket depends on renewing it
const renew = (e, ticket, user) => !counts(e, ticket, user) ? user.paid_until : undefined;

export async function upcoming(c) {
  const events = (await c.env.DB.prepare(PUBLIC).bind(today(), since()).all()).results.map(readEvent), have = await mine(c, c.user);
  const ticket = e => have.find(t => t.event_id === e.id);
  return events.map(e => ({
    ...face(e), drink: e.items.some(i => i.label === 'Bebida grátis' && i.metal > 0), sale: e.entry === 'all' || (!!e.test && !!e.price),
    ...(c.user ? { included: e.entry === 'paid' && (covers(c.user, e) || ahead(c.user, e)), mine: counts(e, ticket(e), c.user) || (ahead(c.user, e) && waits(e, ticket(e), c.user)), renew: ahead(c.user, e) && renew(e, ticket(e), c.user) } : {}),
  }));
}
// Public: what the Eventos page and the ticket page show
export const agenda = async c => json({ user: !!c.user, month: MONTH, events: await upcoming(c) });

// The account page: the subscription, the tickets this person has and what they can still get
export async function events(c, open) {
  const now = open && await standing(c, open, c.user);
  // where they already were tonight is not something to come, even if they were let in without a ticket
  const been = (await c.env.DB.prepare(`SELECT event_id FROM uses WHERE who = ? AND item = 'in'`).bind(await person(c, c.user)).all()).results.map(u => u.event_id);
  return { month: MONTH, events: (await upcoming(c)).filter(e => e.id === open?.id || !been.includes(e.id)), coming: await coming(c, c.user, open),
    now: open && { ...face(open), ticket: now.free || !!now.entered, sale: onSale(open) } };
}

// { event, price }: the price the page was showing, so nobody pays another one
export async function getTicket(c) {
  const db = c.env.DB, e = readEvent(await db.prepare(`SELECT * FROM events WHERE id = ? AND shown = 1 AND (day >= ? OR opened_at > ?)`).bind(String(c.body.event || ''), today(), since()).first());
  if (!e) return fail('no_event', 404);
  const have = (await mine(c, c.user)).find(t => t.event_id === e.id);
  if (counts(e, have, c.user)) return json({ ok: true });              // never swap a good ticket for one that depends on renewing
  const free = e.entry === 'all' || covers(c.user, e) || ahead(c.user, e);
  if (!free && !(e.test && e.price)) return fail('not_on_sale', 409);
  if (!free && c.body.price !== e.price) return fail('price_changed', 409);
  // one that may have stopped being good gives way to this one
  await db.prepare(`INSERT INTO tickets (event_id, who, user_id, kind, price, at) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT (event_id, who) DO UPDATE SET kind = excluded.kind, price = excluded.price WHERE tickets.kind IN ('free', 'test')`)
    .bind(e.id, await person(c, c.user), c.user.id, free ? 'free' : 'test', free ? 0 : e.price, Date.now()).run();
  return json({ ok: true });
}

// Only what cost nothing can be given back here
export async function dropTicket(c) {
  await c.env.DB.prepare(`DELETE FROM tickets WHERE event_id = ? AND who = ? AND kind IN ('free', 'test')`).bind(String(c.body.event || ''), await person(c, c.user)).run();
  return json({ ok: true });
}

const onSale = e => !!e.shown && !!e.test && !!e.price;
async function coming(c, user, open) {
  const have = await mine(c, user);
  if (!have.length) return [];
  const events = (await c.env.DB.prepare(`SELECT * FROM events WHERE day >= ? AND id NOT IN (SELECT event_id FROM uses WHERE who = ? AND item = 'in')
    ORDER BY day, time LIMIT 100`).bind(today(), await person(c, user)).all()).results.map(readEvent);
  const ticket = e => have.find(t => t.event_id === e.id);
  return events.filter(e => e.id !== open?.id && holds(e, ticket(e), user)).map(e => ({ ...face(e), renew: renew(e, ticket(e), user), ended: !counts(e, ticket(e), user) && !isPaid(user) }));
}

const mark = async (c, user, slot) => (await sign(c.key, `pass|${user.id}|${user.number}|${slot}`)).slice(0, 20);

export async function myPass(c) {
  const u = c.user, number = u.number ?? await giveNumber(c.env.DB, u.id), event = await openNow(c.env.DB);
  const user = { name: u.name, role: u.role, number, paid: isPaid(u, event), since: new Date(u.created_at).getUTCFullYear() };
  const next = await coming(c, u, event);
  if (!event) return json({ user, event: null, coming: next });
  const slot = Math.floor(Date.now() / SLOT), now = await standing(c, event, u), ticket = now.free || !!now.entered;
  const code = ticket && number && `${number}-${slot.toString(36)}-${await mark(c, { id: u.id, number }, slot)}`;
  return json({ user, event: face(event), ticket, code, ...now, sale: onSale(event), coming: next });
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
  return { event, user, item: item.k, max: item.k === 'in' ? 1 : limitOf(item, covers(user, event)), who: await person(c, user) };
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

// The two "Feb 31" test events, with their tickets, go away by themselves on 27 Dec 2026 at 19:40 (Lisbon). After that this can be removed
const TESTS_END = Date.parse('2026-12-27T19:40:00Z');
let ended = false;
export async function endTests(db) {
  if (ended || Date.now() < TESTS_END) return;
  const ids = ['0f31fb31-1800-4a00-8000-000000000001', '0f31fb31-2100-4a00-8000-000000000002'];
  try {
    await db.batch([['uses', 'event_id'], ['tickets', 'event_id'], ['events', 'id']].map(([table, column]) => db.prepare(`DELETE FROM ${table} WHERE ${column} IN (?, ?)`).bind(...ids)));
    ended = true;
  } catch { /* the next request tries again */ }
}
