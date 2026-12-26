/* ──────────────────────────────────────────────────────────────
   /api/club/* — accounts, private films, uploads, and directors' films for the Cinemateca

   Pages in public/conta/: the account, admin/ (films, uploads, people) and realizador/ (a director's own films).
   Nothing is sold here: films have prices, but there is no payment in this file.

   CLOSED until all of this exists; until then every page says "Brevemente":
     DB              D1 database, made by hand in Cloudflare; its id goes in wrangler.jsonc
     FILMS           R2 bucket benares-films, EU jurisdiction (wrangler.jsonc)
     EMAIL           Cloudflare Email Sending (wrangler.jsonc). Needs the Workers Paid plan and thebenaresclub.com added
                     under Email Sending. To change service, edit sendCode() only
     ADMIN_EMAILS    secret: who is admin, separated by commas. A secret because this repository is public
     CLUB_OPEN       'yes' in wrangler.jsonc: the switch. Anything else keeps it closed

   Log in: a 6-digit code by email, 10 minutes, 5 tries, one use; or a password, for whoever made one (password.js).
   The first time is always by code, which proves the email is theirs. Changing or removing a password needs the current one, or a
   code login in the last hour (`sessions.proved_at`): that is also the way out for whoever forgot it.
   A code only works in the browser that asked for it, so a stranger can't use up or cancel someone else's.
   The browser gets a random token in an HttpOnly cookie; the database keeps only its hash.

   Films: the file is sent in pieces (R2 multipart) and only served by filmVideo(), which checks the
   visitor on every request. Who may watch: admins; everyone logged in when access is 'members';
   people with a row in `grants` when it is 'private'. Renting and buying will add rows to `grants`.

   Directors (role given by an admin): they make a film, upload it and set its prices. `review` says where it is:
     ''  the house's own    draft  being prepared    sent  waiting for an admin    back  returned with a note    live  in the Cinemateca
   They can change a film only in draft or back; prices always. The director gets half of what the viewer pays; the club
   keeps the rest and pays the payment fees and VAT from it (CUT).
   Each film keeps the split its director accepted when sending it (`films.cut`).

   Card numbers, passes with a QR code, events and the door: pass.js.

   House films: a new one is hidden until an admin approves it (`listed`); then it is in the public Cinemateca. `kept`: an admin decided it stays out, so it isn't waiting for anyone. It says nothing about who may watch it: that is `access` and `published`.
   ────────────────────────────────────────────────────────────── */

import { endTests, PASS_TABLES, USER_COLUMNS, EVENT_COLUMNS, NUMBER_INDEX, giveNumber, giveNumbers, isPaid, setCard, listEvents, saveEvent, switchEvent, deleteEvent, forgetUses, agenda, events, getTicket, dropTicket, openNow, attended, attendance, myPass, doorNow, readPass, giveItem, takeBack } from './pass.js';
import { hashPassword, rightPassword, weakPassword, MAX_PASSWORD } from './password.js';

const FROM = { email: 'noreply@thebenaresclub.com', name: 'Club Benares' };   // also in wrangler.jsonc
const SITE = 'https://thebenaresclub.com';
const SESSION_DAYS = 30;
const CODE_MINUTES = 10;
const CODE_TRIES = 5;
const MAILS_A_DAY = 90;                      // about 2,700 a month: Cloudflare includes 3,000, then charges
const MAILS_NEW = 60;                        // of those, for emails without an account, so strangers can't use them all up
const MAILS_EVENT = 150, MAILS_EVENT_NEW = 120, MAILS_EVENT_IP = 80;      // with an event open: people make their card at the door, on the same wifi. One connection can't use them all up
const PART = 16 * 1024 * 1024;               // Cloudflare refuses requests over 100 MB; R2 wants equal pieces of 5 MB or more
const MAX_FILM = 60 * 1024 * 1024 * 1024;
const CUT = 50;                                           // % of the price that stays with the club
const MAX_DIRECTOR_FILM = 15 * 1024 * 1024 * 1024, MAX_DIRECTOR_FILMS = 10, MAX_POSTER = 3 * 1024 * 1024;
const MINUTE = 60e3, HOUR = 60 * MINUTE, DAY = 24 * HOUR;

const TABLES = [
  `CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL DEFAULT '', role TEXT NOT NULL DEFAULT 'member', created_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id)`,
  `CREATE TABLE IF NOT EXISTS codes (email TEXT NOT NULL, browser TEXT NOT NULL, hash TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 0, expires_at INTEGER NOT NULL, PRIMARY KEY (email, browser))`,
  `CREATE TABLE IF NOT EXISTS limits (key TEXT PRIMARY KEY, since INTEGER NOT NULL, hits INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS films (id TEXT PRIMARY KEY, title TEXT NOT NULL, year TEXT NOT NULL DEFAULT '', access TEXT NOT NULL DEFAULT 'private', published INTEGER NOT NULL DEFAULT 0, file TEXT, size INTEGER, created_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS uploads (id TEXT PRIMARY KEY, film_id TEXT NOT NULL, file TEXT NOT NULL, size INTEGER NOT NULL, mark TEXT NOT NULL, created_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS parts (upload_id TEXT NOT NULL, n INTEGER NOT NULL, etag TEXT NOT NULL, PRIMARY KEY (upload_id, n))`,
  `CREATE TABLE IF NOT EXISTS seen (film_id TEXT NOT NULL, what TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (film_id, what))`,
  `CREATE TABLE IF NOT EXISTS grants (user_id TEXT NOT NULL, film_id TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'gift', until INTEGER, created_at INTEGER NOT NULL, PRIMARY KEY (user_id, film_id, kind))`,
];
// Added after the first version: the live table already existed
const FILM_COLUMNS = {
  owner: 'TEXT', review: `TEXT NOT NULL DEFAULT ''`, note: `TEXT NOT NULL DEFAULT ''`, director: `TEXT NOT NULL DEFAULT ''`, synopsis: `TEXT NOT NULL DEFAULT ''`,
  minutes: 'INTEGER', rent: 'INTEGER', buy: 'INTEGER', cut: 'INTEGER', poster: 'TEXT', sent_at: 'INTEGER', listed: 'INTEGER NOT NULL DEFAULT 0', kept: 'INTEGER NOT NULL DEFAULT 0', carted: 'INTEGER NOT NULL DEFAULT 0',   // rent and buy in cents, cut in %
};

export const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers },
});
export const fail = (error, status = 400) => json({ error }, status);
const hex = bytes => [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('');
const random = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha256 = async text => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
const admins = env => String(env.ADMIN_EMAILS || '').split(/[,;\s]+/).map(s => s.trim().toLowerCase()).filter(Boolean);

export function same(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

function missing(env) {
  return [!env.DB && 'database', !env.FILMS && 'films', !env.EMAIL && 'email', !admins(env).length && 'admin', env.CLUB_OPEN !== 'yes' && 'switch'].filter(Boolean);
}

// Tables and the signing key, once per Worker instance
let setup = null;
function prepare(env) {
  if (!setup) {
    setup = (async () => {
      await env.DB.batch([...TABLES, ...PASS_TABLES].map(sql => env.DB.prepare(sql)));
      for (const [table, columns] of [['films', FILM_COLUMNS], ['users', { ...USER_COLUMNS, pass: 'TEXT' }], ['events', EVENT_COLUMNS], ['sessions', { proved_at: 'INTEGER NOT NULL DEFAULT 0' }]]) {
        const have = (await env.DB.prepare(`PRAGMA table_info(${table})`).all()).results.map(r => r.name);
        for (const [name, type] of Object.entries(columns)) {
          if (have.includes(name)) continue;
          try { await env.DB.prepare(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`).run(); }
          catch (e) { if (!/duplicate column/i.test(String(e && e.message))) throw e; }   // another instance was faster
        }
      }
      await env.DB.prepare(NUMBER_INDEX).run();
      await env.DB.prepare(`INSERT OR IGNORE INTO settings (key, value) VALUES ('signing', ?)`).bind(random(32)).run();
      const row = await env.DB.prepare(`SELECT value FROM settings WHERE key = 'signing'`).first();
      return crypto.subtle.importKey('raw', new TextEncoder().encode(row.value), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    })();
    setup.catch(() => { setup = null; });    // try again on the next request
  }
  return setup;
}
export const sign = async (key, text) => hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)));

// One person's address. A home connection has a whole IPv6 /64, so that counts as one
function address(request) {
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  if (!ip.includes(':')) return ip;
  const [a, b] = ip.split('::');
  const left = a ? a.split(':') : [], right = b ? b.split(':') : [];
  const all = b === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return all.slice(0, 4).map(g => g.toLowerCase().replace(/^0+(?=.)/, '')).join(':');
}

// Counts in the database, since each Worker instance has its own memory. The key is signed: no address is stored
async function allowed(c, name, who, max, span) {
  const now = Date.now();
  const row = await c.env.DB.prepare(
    `INSERT INTO limits (key, since, hits) VALUES (?1, ?2, 1) ON CONFLICT (key) DO UPDATE SET
     hits = CASE WHEN since < ?3 THEN 1 ELSE hits + 1 END, since = CASE WHEN since < ?3 THEN ?2 ELSE since END RETURNING hits`
  ).bind(`${name}:${await sign(c.key, who)}`, now, now - span).first();
  return row.hits <= max;
}

// The same counter for the newsletter form (worker.js), which must keep working when the accounts don't
export async function underLimit(request, env, email) {
  try {
    const c = { env, key: await prepare(env) }, ip = address(request);
    return await allowed(c, 'news-ip', ip, 20, HOUR) && await allowed(c, 'news-ip-day', ip, 60, DAY)
      && await allowed(c, 'news-one', email.toLowerCase().replace(/\+[^@]*@/, '@'), 5, DAY) && await allowed(c, 'news', 'all', 200, DAY);
  } catch (err) { console.error('club: underLimit', err && err.message); return true; }
}

/* ── who is asking ── */

// http only happens in local tests: handleClub refuses it anywhere else
const cookieName = (url, name) => (url.protocol === 'https:' ? '__Host-' : '') + name;
function cookie(url, value, seconds, name = 'club') {
  return `${cookieName(url, name)}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; SameSite=Lax${url.protocol === 'https:' ? '; Secure' : ''}`;
}
function token(request, url, name = 'club') {
  for (const part of (request.headers.get('Cookie') || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === cookieName(url, name)) {
      const value = part.slice(i + 1).trim();
      return /^[0-9a-f]{64}$/.test(value) ? value : '';
    }
  }
  return '';
}
async function visitor(c) {
  const t = token(c.request, c.url);
  if (!t) return null;
  const user = await c.env.DB.prepare(
    `SELECT u.id, u.email, u.name, u.role, u.created_at, u.number, u.paid, u.paid_until, u.door, u.pass IS NOT NULL AS has_pass, s.proved_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.hash = ? AND s.expires_at > ?`
  ).bind(await sha256(t), Date.now()).first();
  if (user && admins(c.env).includes(user.email)) user.role = 'admin';
  return user;
}

// For the pages outside /api/club/ that only admins may open (/posts/, in worker.js). Any problem means no
export async function isAdmin(request, env, url) {
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if ((url.protocol !== 'https:' && !local) || missing(env).length || !token(request, url)) return false;
  try { await prepare(env); return (await visitor({ request, env, url }))?.role === 'admin'; }
  catch (err) { console.error('club: isAdmin', err && err.message); return false; }
}

/* ── log in ── */

const EMAIL = {
  pt: { subject: c => `${c} é o teu código`, text: c => `O teu código para entrar no Club Benares:\n\n${c}\n\nÉ válido durante ${CODE_MINUTES} minutos. Se não foste tu, ignora este email.` },
  en: { subject: c => `${c} is your code`, text: c => `Your code to log in to Club Benares:\n\n${c}\n\nIt is valid for ${CODE_MINUTES} minutes. If this wasn’t you, ignore this email.` },
  es: { subject: c => `${c} es tu código`, text: c => `Tu código para entrar en Club Benares:\n\n${c}\n\nEs válido durante ${CODE_MINUTES} minutos. Si no fuiste tú, ignora este correo.` },
};

// Plain colours and system fonts: mail apps drop almost everything else
const emailHtml = (code, text) => {
  const [hello, , rest] = text.split('\n\n');
  return `<div style="background:#000;padding:40px 20px;font-family:Helvetica,Arial,sans-serif;color:#f0e8d8;text-align:center">
<p style="margin:0 0 32px;font-size:15px;font-weight:bold;letter-spacing:3px">CLUB BENARES</p>
<p style="margin:0 0 20px;font-size:16px">${hello}</p>
<p style="display:inline-block;margin:0 0 24px;padding:18px 26px;border:1px solid #6b675e;border-radius:8px;font-size:34px;font-weight:bold;letter-spacing:8px">${code}</p>
<p style="margin:0;font-size:13px;line-height:1.6;color:#a39d92">${rest}</p></div>`;
};

async function sendCode(env, email, code, lang) {
  const t = EMAIL[lang] || EMAIL.pt;
  await env.EMAIL.send({ from: FROM, to: email, subject: t.subject(code), text: t.text(code), html: emailHtml(code, t.text(code)) });
}

function readEmail(value) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return email.length <= 254 && /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(email) ? email : null;
}

async function askCode(c) {
  const email = readEmail(c.body.email);
  if (!email) return fail('invalid_email');
  const ip = address(c.request), inbox = email.replace(/\+[^@]*@/, '@'), boss = admins(c.env).includes(email);
  const known = boss || await c.env.DB.prepare(`SELECT id FROM users WHERE email = ?`).bind(email).first();
  const night = !!(await openNow(c.env.DB));
  const ok = await allowed(c, 'code-ip', ip, night ? MAILS_EVENT_IP : 20, HOUR) && await allowed(c, 'code-ip-day', ip, night ? MAILS_EVENT_IP : 40, DAY)
    && await allowed(c, 'code-one', `${inbox}|${ip}`, 5, HOUR) && await allowed(c, 'code-inbox', inbox, boss ? 20 : 10, DAY)
    && (known || await allowed(c, 'mail-new', 'all', night ? MAILS_EVENT_NEW : MAILS_NEW, DAY)) && (await allowed(c, 'mail', 'all', night ? MAILS_EVENT : MAILS_A_DAY, DAY) || boss);
  if (!ok) return fail('too_many', 429);

  const n = crypto.getRandomValues(new Uint32Array(2));
  const code = String(Number((BigInt(n[0]) << 32n | BigInt(n[1])) % 1000000n)).padStart(6, '0');
  const now = Date.now(), db = c.env.DB, browser = token(c.request, c.url, 'club-ask') || random(32);
  await db.batch([
    db.prepare(`DELETE FROM codes WHERE expires_at < ?`).bind(now),
    db.prepare(`DELETE FROM sessions WHERE expires_at < ?`).bind(now),
    db.prepare(`DELETE FROM limits WHERE since < ?`).bind(now - 2 * DAY),
    db.prepare(`INSERT OR REPLACE INTO codes (email, browser, hash, tries, expires_at) VALUES (?, ?, ?, 0, ?)`)
      .bind(email, await sha256(browser), await sign(c.key, `${email}|${code}`), now + CODE_MINUTES * MINUTE),
  ]);
  let sent = false;
  try { await sendCode(c.env, email, code, c.body.lang); sent = true; } catch (e) { console.error('club: email not sent', e && e.code); }
  return sent ? json({ ok: true }, 200, { 'Set-Cookie': cookie(c.url, browser, HOUR / 1000, 'club-ask') }) : fail('not_sent', 502);
}

async function logIn(c) {
  const email = readEmail(c.body.email), code = String(c.body.code || '').replace(/\s/g, ''), db = c.env.DB, now = Date.now();
  if (!email || !/^\d{6}$/.test(code)) return fail('wrong_code', 401);
  if (!(await allowed(c, 'login-ip', address(c.request), (await openNow(c.env.DB)) ? 200 : 40, HOUR))) return fail('too_many', 429);
  const browser = await sha256(token(c.request, c.url, 'club-ask'));
  // the try is counted before the code is compared, so tries sent at the same time count too
  const row = await db.prepare(`UPDATE codes SET tries = tries + 1 WHERE email = ? AND browser = ? AND expires_at > ? AND tries < ? RETURNING hash`)
    .bind(email, browser, now, CODE_TRIES).first();
  if (!row) return fail('code_over', 401);           // expired, used, or too many tries. Only about this browser's own code
  if (!same(row.hash, await sign(c.key, `${email}|${code}`))) return fail('wrong_code', 401);
  if (!(await db.prepare(`DELETE FROM codes WHERE email = ? AND browser = ? AND hash = ? RETURNING email`).bind(email, browser, row.hash).first())) return fail('wrong_code', 401);

  const first = await db.prepare(`INSERT OR IGNORE INTO users (id, email, created_at) VALUES (?, ?, ?) RETURNING id`).bind(random(12), email, now).first();
  const user = await db.prepare(`SELECT id FROM users WHERE email = ?`).bind(email).first();
  if (first) await giveNumber(db, user.id);
  const t = random(32);
  await db.prepare(`INSERT INTO sessions (hash, user_id, expires_at, proved_at) VALUES (?, ?, ?, ?)`).bind(await sha256(t), user.id, now + SESSION_DAYS * DAY, now).run();
  return json({ ok: true, first: !!first }, 200, { 'Set-Cookie': cookie(c.url, t, SESSION_DAYS * DAY / 1000) });
}

// Every try counts before it is checked, and the same way whether or not the account exists
async function mayTry(c, email) {
  const ip = address(c.request);
  return await allowed(c, 'pass-ip', ip, (await openNow(c.env.DB)) ? 200 : 40, HOUR) && await allowed(c, 'pass-one', `${email}|${ip}`, 10, HOUR) && await allowed(c, 'pass-day', email, 50, DAY);
}
const readPassword = value => typeof value === 'string' && value.length <= MAX_PASSWORD ? value : '';

// The first step of the login page: is there a password for this email? No account and no password are the same answer.
// It does tell a stranger that an email has one; the club chose that, so people don't have to guess. Hence the limit
async function howToEnter(c) {
  const email = readEmail(c.body.email), night = !!(await openNow(c.env.DB)), ip = address(c.request);
  if (!email) return fail('invalid_email');
  if (!(await allowed(c, 'how-ip', ip, night ? 200 : 40, HOUR) && await allowed(c, 'how-day', ip, night ? 400 : 100, DAY))) return fail('too_many', 429);
  return json({ password: !!(await c.env.DB.prepare(`SELECT 1 FROM users WHERE email = ? AND pass IS NOT NULL`).bind(email).first()) });
}

async function passwordLogin(c) {
  const email = readEmail(c.body.email), password = readPassword(c.body.password), db = c.env.DB;
  if (!email) return fail('invalid_email');
  if (!password) return fail('wrong_password', 401);
  if (!(await mayTry(c, email))) return fail('use_code', 429);
  const user = await db.prepare(`SELECT id, pass FROM users WHERE email = ?`).bind(email).first();
  if (!(await rightPassword(password, user?.pass))) return fail('wrong_password', 401);
  const t = random(32);
  // only if the password is still that one: it may have been changed while this was being checked
  const row = await db.prepare(`INSERT INTO sessions (hash, user_id, expires_at) SELECT ?, id, ? FROM users WHERE id = ? AND pass = ? RETURNING user_id`)
    .bind(await sha256(t), Date.now() + SESSION_DAYS * DAY, user.id, user.pass).first();
  return row ? json({ ok: true }, 200, { 'Set-Cookie': cookie(c.url, t, SESSION_DAYS * DAY / 1000) }) : fail('wrong_password', 401);
}

const proved = user => user.proved_at > Date.now() - HOUR;

// { password, current } makes or changes it; { remove: true, current } takes it away
async function setPassword(c) {
  const db = c.env.DB, { id, email } = c.user, remove = c.body.remove === true;
  const next = typeof c.body.password === 'string' ? c.body.password : '', weak = !remove && weakPassword(next, email);
  if (weak) return fail(weak);
  const old = (await db.prepare(`SELECT pass FROM users WHERE id = ?`).bind(id).first())?.pass ?? null;
  if (old && !proved(c.user)) {
    const current = readPassword(c.body.current);
    if (!current) return fail('need_current', 403);
    if (!(await mayTry(c, email))) return fail('use_code', 429);
    if (!(await rightPassword(current, old))) return fail('wrong_current', 403);
  }
  const fresh = remove ? null : await hashPassword(next), here = await sha256(token(c.request, c.url));
  // together: a saved password always means that whoever got in with the old one is out
  const [done] = await db.batch([
    db.prepare(`UPDATE users SET pass = ? WHERE id = ? AND pass IS ? RETURNING id`).bind(fresh, id, old),
    ...(old ? [db.prepare(`DELETE FROM sessions WHERE user_id = ? AND hash != ? AND EXISTS (SELECT 1 FROM users WHERE id = ? AND pass IS ?)`).bind(id, here, id, fresh)] : []),
  ]);
  if (!done.results.length) return fail('try_again', 409);
  return json({ ok: true, password: !remove, changed: !!old });
}

async function logOut(c) {
  const all = c.body.all && c.user;
  await (all ? c.env.DB.prepare(`DELETE FROM sessions WHERE user_id = ?`).bind(c.user.id)
    : c.env.DB.prepare(`DELETE FROM sessions WHERE hash = ?`).bind(await sha256(token(c.request, c.url)))).run();
  return json({ ok: true }, 200, { 'Set-Cookie': cookie(c.url, '', 0) });
}

async function setName(c) {
  const name = String(c.body.name || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 80);
  await c.env.DB.prepare(`UPDATE users SET name = ? WHERE id = ?`).bind(name, c.user.id).run();
  return json({ ok: true, name });
}

async function deleteAccount(c) {
  if (c.body.as !== c.user.email) return fail('other_account', 409);
  const db = c.env.DB, id = c.user.id;
  if (await db.prepare(`SELECT id FROM films WHERE owner = ?`).bind(id).first()) return fail('has_films', 409);
  await db.batch([
    ...forgetUses(db, id),
    db.prepare(`DELETE FROM grants WHERE user_id = ?`).bind(id), db.prepare(`DELETE FROM sessions WHERE user_id = ?`).bind(id),
    db.prepare(`DELETE FROM codes WHERE email = ?`).bind(c.user.email), db.prepare(`DELETE FROM users WHERE id = ?`).bind(id),
  ]);
  return json({ ok: true }, 200, { 'Set-Cookie': cookie(c.url, '', 0) });
}

/* ── films ── */

const CAN_WATCH = `f.published = 1 AND f.file IS NOT NULL AND (f.access = 'members' OR EXISTS
  (SELECT 1 FROM grants g WHERE g.film_id = f.id AND g.user_id = ?1 AND (g.until IS NULL OR g.until > ?2)))`;

async function me(c) {
  if (!c.user) return json({ open: true, user: null });
  // ?como=membro or subscritor: an admin sees their page as that person would have it. Only this answer changes
  const as = c.user.role === 'admin' && ['membro', 'subscritor'].indexOf(c.url.searchParams.get('como')) + 1;
  if (as) c.user = { ...c.user, role: 'member', door: 0, paid: as - 1, paid_until: null };
  // admins see every film that has a file, also the hidden ones
  const films = c.user.role === 'admin' ? await c.env.DB.prepare(
    `SELECT id, title, year, poster, NULL AS until, published = 0 AS hidden FROM films WHERE file IS NOT NULL AND review NOT IN ('draft', 'back') ORDER BY created_at DESC`
  ).all() : await c.env.DB.prepare(
    `SELECT f.id, f.title, f.year, f.poster, (SELECT CASE WHEN SUM(g.until IS NULL) > 0 THEN NULL ELSE MAX(g.until) END FROM grants g
       WHERE g.film_id = f.id AND g.user_id = ?1 AND f.access = 'private') AS until
     FROM films f WHERE ${CAN_WATCH} ORDER BY f.created_at DESC`
  ).bind(c.user.id, Date.now()).all();
  const { email, name, role } = c.user;
  const owns = !as && !!(await c.env.DB.prepare(`SELECT id FROM films WHERE owner = ?`).bind(c.user.id).first());
  const waiting = role !== 'admin' ? undefined : (await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM films WHERE (review = '' AND listed = 0 AND kept = 0) OR review = 'sent'`).first()).n;
  const number = c.user.number ?? await giveNumber(c.env.DB, c.user.id), event = await openNow(c.env.DB), tonight = event?.title ?? null;
  const paid = isPaid(c.user, event);
  return json({ open: true, user: { email, name, role, owns, number, paid, until: paid ? c.user.paid_until : null, door: role === 'admin' || !!c.user.door, password: !!c.user.has_pass, proved: proved(c.user), since: new Date(c.user.created_at).getUTCFullYear() },
    ...await events(c, event), tonight, attended: await attended(c, c.user), films: films.results, waiting });
}

// bytes=a-b. Anything else gets the whole film, as the standard asks
function readRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec((header || '').trim());
  if (!m || (!m[1] && !m[2])) return null;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (m[1] && m[2] && Number(m[2]) < start) return null;
  return start >= size ? 'outside' : { start, end };
}

async function filmVideo(c, id) {
  if (!c.user) return fail('log_in', 401);
  const db = c.env.DB;
  const film = c.user.role === 'admin'
    ? await db.prepare(`SELECT file, size FROM films WHERE id = ? AND file IS NOT NULL`).bind(id).first()
    : await db.prepare(`SELECT f.file, f.size FROM films f WHERE f.id = ?3 AND f.file IS NOT NULL AND (f.owner = ?1 OR (${CAN_WATCH}))`).bind(c.user.id, Date.now(), id).first();
  if (!film) return fail('no_access', 403);

  const headers = {
    'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'inline', 'Cross-Origin-Resource-Policy': 'same-origin',
  };
  const range = readRange(c.request.headers.get('Range'), film.size);
  if (range === 'outside') return new Response(null, { status: 416, headers: { ...headers, 'Content-Range': `bytes */${film.size}` } });
  const length = range ? range.end - range.start + 1 : film.size;
  headers['Content-Length'] = String(length);
  if (range) headers['Content-Range'] = `bytes ${range.start}-${range.end}/${film.size}`;
  const status = range ? 206 : 200;
  if (c.request.method === 'HEAD') return new Response(null, { status, headers });
  const object = await c.env.FILMS.get(film.file, range ? { range: { offset: range.start, length } } : undefined);
  return object ? new Response(object.body, { status, headers }) : fail('no_file', 404);
}

/* ── admin ── */

async function adminList(c) {
  const db = c.env.DB;
  await giveNumbers(db);
  const [films, users, grants, uploads, seen, total] = await db.batch([
    db.prepare(`SELECT f.id, f.title, f.year, f.access, f.published, f.size, f.file IS NOT NULL AS ready, f.review, f.note, f.director, f.synopsis, f.minutes,
      f.rent, f.buy, f.cut, f.poster, f.sent_at, f.listed, f.kept, f.carted, u.email AS owner FROM films f LEFT JOIN users u ON u.id = f.owner WHERE f.review != 'draft' ORDER BY f.created_at DESC`),
    db.prepare(`SELECT id, email, name, role, created_at, number, paid, paid_until, door FROM users ORDER BY created_at DESC LIMIT 5000`),
    db.prepare(`SELECT g.film_id, g.until, g.kind, u.email FROM grants g JOIN users u ON u.id = g.user_id ORDER BY u.email`),
    db.prepare(`SELECT id, film_id, size FROM uploads`),
    db.prepare(`SELECT film_id, what, n FROM seen`),
    db.prepare(`SELECT COUNT(*) AS n FROM users`),
  ]);
  const boss = admins(c.env);
  return json({
    films: films.results, interest: interest(films.results, seen.results), grants: grants.results, uploads: uploads.results,
    people: total.results[0].n, users: users.results.map(u => ({ ...u, role: boss.includes(u.email) ? 'admin' : u.role, metal: isPaid(u) })), events: await listEvents(db), attendance: await attendance(db),
  });
}

const slug = title => title.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 100);

async function saveFilm(c) {
  const b = c.body, db = c.env.DB, title = String(b.title || '').trim().slice(0, 120), year = String(b.year || '').trim().slice(0, 4);
  if (!title || (year && !/^\d{4}$/.test(year))) return fail('invalid_film');
  const access = b.access === 'members' ? 'members' : 'private', published = b.published ? 1 : 0, prices = readPrices(b);
  if (!prices) return fail('invalid_price');
  if (b.id) {
    const minutes = b.minutes ?? null, was = b.was || {};
    if (!goodMinutes(minutes)) return fail('invalid_minutes');
    // only over what the page was showing, so an old tab can't undo someone's change
    const row = await db.prepare(`UPDATE films SET title = ?, year = ?, access = ?, published = ?, rent = ?, buy = ?, director = ?, synopsis = ?, minutes = ?
      WHERE id = ? AND review = '' AND title = ? AND year = ? AND access = ? AND published = ? AND rent IS ? AND buy IS ? AND director = ? AND synopsis = ? AND minutes IS ? RETURNING id`)
      .bind(title, year, access, published, prices.rent, prices.buy, line(b.director, 120), readSynopsis(b), minutes,
        String(b.id), String(was.title), String(was.year), String(was.access), was.published ? 1 : 0, was.rent ?? null, was.buy ?? null,
        String(was.director ?? ''), String(was.synopsis ?? ''), was.minutes ?? null).first();
    return row ? json({ ok: true, id: row.id }) : fail('changed', 409);
  }
  const id = slug(title);
  if (!id) return fail('invalid_film');
  const row = await db.prepare(`INSERT OR IGNORE INTO films (id, title, year, access, published, created_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id`)
    .bind(id, title, year, access, published, Date.now()).first();
  return row ? json({ ok: true, id }) : fail('film_exists', 409);
}

// A house film waits for an admin's approval before everyone sees it in the Cinemateca
async function listFilm(c) {
  const row = await c.env.DB.prepare(`UPDATE films SET listed = ?1, kept = 1 - ?1 WHERE id = ?2 AND review = '' RETURNING id`).bind(c.body.ok === true ? 1 : 0, String(c.body.id || '')).first();
  return row ? json({ ok: true }) : fail('no_film', 404);
}

async function deleteFilm(c) {
  const db = c.env.DB, id = String(c.body.id || '');
  const film = await db.prepare(`SELECT file, poster FROM films WHERE id = ?`).bind(id).first();
  if (!film) return fail('no_film', 404);
  const open = await db.prepare(`SELECT id, file FROM uploads WHERE film_id = ?`).bind(id).all();
  for (const u of open.results) await dropUpload(c, u);
  await db.batch([db.prepare(`DELETE FROM grants WHERE film_id = ?`).bind(id), db.prepare(`DELETE FROM films WHERE id = ?`).bind(id),
    ...(Object.hasOwn(ON_PAGE, id) ? [] : [db.prepare(`DELETE FROM seen WHERE film_id = ?`).bind(id)])]);   // a film of the page itself stays public, with its totals
  for (const key of [film.file, film.poster]) if (key) await c.env.FILMS.delete(key);
  return json({ ok: true });
}

async function deleteOwn(c) {
  const own = await c.env.DB.prepare(`SELECT id FROM films WHERE id = ? AND owner = ? AND review IN ('draft', 'back')`).bind(String(c.body.id || ''), c.user.id).first();
  return own ? deleteFilm(c) : fail('no_film', 404);
}

async function setGrant(c) {
  const b = c.body, db = c.env.DB, email = readEmail(b.email), film = String(b.film || '');
  if (!email) return fail('invalid_email');
  const user = await db.prepare(`SELECT id FROM users WHERE email = ?`).bind(email).first();
  if (!user) return fail('no_user', 404);
  if (b.remove) {
    await db.prepare(`DELETE FROM grants WHERE user_id = ? AND film_id = ? AND kind = 'gift'`).bind(user.id, film).run();
    return json({ ok: true });
  }
  if (!(await db.prepare(`SELECT id FROM films WHERE id = ?`).bind(film).first())) return fail('no_film', 404);
  const days = Number(b.days);
  if (b.days && !(days > 0 && days <= 3650)) return fail('invalid_days');
  await db.prepare(`INSERT OR REPLACE INTO grants (user_id, film_id, kind, until, created_at) VALUES (?, ?, 'gift', ?, ?)`)
    .bind(user.id, film, days ? Math.round(Date.now() + days * DAY) : null, Date.now()).run();
  return json({ ok: true });
}

async function setRole(c) {
  const role = c.body.role === 'director' ? 'director' : 'member';
  const row = await c.env.DB.prepare(`UPDATE users SET role = ? WHERE id = ? RETURNING id`).bind(role, String(c.body.id || '')).first();
  return row ? json({ ok: true }) : fail('no_user', 404);
}

/* Upload: start → one PUT per piece, in any order, again if it fails → finish.
   `parts` remembers what has arrived, so choosing the same file again goes on where it stopped. */

// The film, if this person may change it: admins the house's films, directors their own while it isn't sent or live
const canEdit = c => c.user.role === 'admin' ? `review = '' AND ? IS NOT NULL` : `owner = ? AND review IN ('draft', 'back')`;
const editable = (c, id) => c.env.DB.prepare(`SELECT id, file, poster FROM films WHERE id = ? AND ${canEdit(c)}`).bind(id, c.user.id).first();
// Asks again while writing: the film may have been sent or deleted during a long upload
const setFile = (c, id, column, key, old, size) => c.env.DB.prepare(`UPDATE films SET ${column} = ?${size ? ', size = ' + Number(size) : ''} WHERE id = ? AND ${canEdit(c)} AND ${column} IS ? RETURNING id`)
  .bind(key, id, c.user.id, old);

async function dropUpload(c, upload) {
  try { await c.env.FILMS.resumeMultipartUpload(upload.file, upload.id).abort(); } catch (e) { /* already gone; R2 also clears them after 7 days */ }
  await c.env.FILMS.delete(upload.file);                       // it may already be complete. A film never points to a file with an open upload
  await c.env.DB.batch([
    c.env.DB.prepare(`DELETE FROM parts WHERE upload_id = ?`).bind(upload.id), c.env.DB.prepare(`DELETE FROM uploads WHERE id = ?`).bind(upload.id),
  ]);
}

async function startUpload(c) {
  const db = c.env.DB, film = String(c.body.film || ''), size = Number(c.body.size), mark = String(c.body.mark || '').slice(0, 300);
  if (!Number.isSafeInteger(size) || size < 12 || size > (c.user.role === 'admin' ? MAX_FILM : MAX_DIRECTOR_FILM)) return fail('invalid_size');
  if (!(await editable(c, film))) return fail('no_film', 404);
  const open = await db.prepare(`SELECT id, file, size, mark, created_at FROM uploads WHERE film_id = ?`).bind(film).all();
  for (const u of open.results) {
    if (u.size === size && u.mark === mark && u.created_at > Date.now() - 6 * DAY) {
      const have = await db.prepare(`SELECT n FROM parts WHERE upload_id = ?`).bind(u.id).all();
      return json({ ok: true, upload: u.id, part: PART, have: have.results.map(p => p.n) });
    }
    await dropUpload(c, u);
  }
  const file = `films/${film}/${random(8)}.mp4`;
  const upload = await c.env.FILMS.createMultipartUpload(file, { httpMetadata: { contentType: 'video/mp4' } });
  await db.prepare(`INSERT INTO uploads (id, film_id, file, size, mark, created_at) VALUES (?, ?, ?, ?, ?, ?)`).bind(upload.uploadId, film, file, size, mark, Date.now()).run();
  return json({ ok: true, upload: upload.uploadId, part: PART, have: [] });
}

const pieces = size => Math.ceil(size / PART);

async function putPart(c) {
  const id = c.url.searchParams.get('upload') || '', n = Number(c.url.searchParams.get('n'));
  const upload = await c.env.DB.prepare(`SELECT * FROM uploads WHERE id = ?`).bind(id).first();
  if (!upload || !(await editable(c, upload.film_id))) return fail('no_upload', 404);
  if (!Number.isInteger(n) || n < 1 || n > pieces(upload.size)) return fail('invalid_part');
  const expected = n < pieces(upload.size) ? PART : upload.size - PART * (n - 1);
  if (Number(c.request.headers.get('Content-Length')) !== expected || !c.request.body) return fail('invalid_part');
  // R2 drops the old piece when a new one starts, so forget it first: if this fails, it shows as missing
  await c.env.DB.prepare(`DELETE FROM parts WHERE upload_id = ? AND n = ?`).bind(id, n).run();
  const part = await c.env.FILMS.resumeMultipartUpload(upload.file, id).uploadPart(n, c.request.body);
  await c.env.DB.prepare(`INSERT OR REPLACE INTO parts (upload_id, n, etag) VALUES (?, ?, ?)`).bind(id, n, part.etag).run();
  return json({ ok: true });
}

async function finishUpload(c) {
  const db = c.env.DB, id = String(c.body.upload || '');
  const upload = await db.prepare(`SELECT * FROM uploads WHERE id = ?`).bind(id).first();
  const film = upload && await editable(c, upload.film_id);
  if (!film) return fail('no_upload', 404);
  const parts = (await db.prepare(`SELECT n, etag FROM parts WHERE upload_id = ? ORDER BY n`).bind(id).all()).results;
  if (parts.length !== pieces(upload.size)) return fail('parts_missing', 409);
  // a second "finish" after a lost answer finds the file already complete
  let head = await c.env.FILMS.head(upload.file);
  if (!head) {
    let error = null;
    try { await c.env.FILMS.resumeMultipartUpload(upload.file, id).complete(parts.map(p => ({ partNumber: p.n, etag: p.etag }))); } catch (e) { error = e; }
    head = await c.env.FILMS.head(upload.file);
    if (!head) {
      // 10024: R2 no longer has this upload. 10025: it lost a piece. Neither can be repaired: start again
      if (!/1002[45]/.test(String(error && error.message))) throw error || new Error('no file after complete');
      await dropUpload(c, upload);
      return fail('upload_lost', 409);
    }
  }
  const start = head && await c.env.FILMS.get(upload.file, { range: { offset: 0, length: 12 } });
  const isMp4 = start && new TextDecoder('latin1').decode(await start.arrayBuffer()).slice(4, 8) === 'ftyp';
  const good = isMp4 && head.size === upload.size;
  const done = [db.prepare(`DELETE FROM parts WHERE upload_id = ?`).bind(id), db.prepare(`DELETE FROM uploads WHERE id = ?`).bind(id)];
  if (good) done.unshift(setFile(c, upload.film_id, 'file', upload.file, film.file, upload.size));
  const [saved] = await db.batch(done);
  if (!good) { await c.env.FILMS.delete(upload.file); return fail('not_mp4', 422); }
  if (!saved.results.length) {
    const now = await db.prepare(`SELECT file FROM films WHERE id = ?`).bind(upload.film_id).first();
    if (now && now.file === upload.file) return json({ ok: true });      // two "finish" at once: the other one did it
    await c.env.FILMS.delete(upload.file);
    return fail(now ? 'not_editable' : 'no_film', 409);
  }
  if (film.file && film.file !== upload.file) await c.env.FILMS.delete(film.file);
  return json({ ok: true });
}

/* ── directors ── */

const line = (v, max) => String(v || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);

async function ownFilms(c) {
  const db = c.env.DB;
  const [films, uploads] = await db.batch([
    db.prepare(`SELECT id, title, year, director, synopsis, minutes, rent, buy, cut, review, note, poster, size, file IS NOT NULL AS ready FROM films WHERE owner = ? ORDER BY created_at DESC`).bind(c.user.id),
    db.prepare(`SELECT p.film_id FROM uploads p JOIN films f ON f.id = p.film_id WHERE f.owner = ?`).bind(c.user.id),
  ]);
  return json({ cut: CUT, films: films.results, uploads: uploads.results });
}

// Cents, or null for "not offered". From 5 € to 500 €
function readPrices(b) {
  const good = v => v === null || (Number.isSafeInteger(v) && v >= 500 && v <= 50000);
  const rent = b.rent ?? null, buy = b.buy ?? null;
  return good(rent) && good(buy) ? { rent, buy } : null;
}

const goodMinutes = m => m === null || (Number.isInteger(m) && m > 0 && m < 1000);
const readSynopsis = b => String(b.synopsis || '').replace(/\s+/g, ' ').trim().slice(0, 1200);

async function saveOwn(c) {
  const b = c.body, db = c.env.DB, title = line(b.title, 120), year = line(b.year, 4), prices = readPrices(b);
  if (!title || (year && !/^\d{4}$/.test(year))) return fail('invalid_film');
  if (!b.id) {
    const n = await db.prepare(`SELECT COUNT(*) AS n FROM films WHERE owner = ? AND review != 'live'`).bind(c.user.id).first();
    if (n.n >= MAX_DIRECTOR_FILMS) return fail('too_many_films', 409);
    const id = `${slug(title) || 'filme'}-${random(3)}`;       // never the same as a house film
    await db.prepare(`INSERT INTO films (id, title, director, owner, review, created_at) VALUES (?, ?, ?, ?, 'draft', ?)`).bind(id, title, c.user.name, c.user.id, Date.now()).run();
    return json({ ok: true, id });
  }
  const minutes = b.minutes ?? null;
  if (!goodMinutes(minutes)) return fail('invalid_minutes');
  if (!prices) return fail('invalid_price');
  const row = await db.prepare(`UPDATE films SET title = ?, year = ?, director = ?, synopsis = ?, minutes = ?, rent = ?, buy = ? WHERE id = ? AND owner = ? AND review IN ('draft', 'back') RETURNING id`)
    .bind(title, year, line(b.director, 120), readSynopsis(b), minutes, prices.rent, prices.buy, String(b.id), c.user.id).first();
  return row ? json({ ok: true, id: row.id }) : fail('not_editable', 409);
}

async function setPrices(c) {
  const p = readPrices(c.body);
  if (!p || (p.rent === null && p.buy === null)) return fail('invalid_price');
  const row = await c.env.DB.prepare(`UPDATE films SET rent = ?, buy = ? WHERE id = ? AND owner = ? RETURNING id`).bind(p.rent, p.buy, String(c.body.id), c.user.id).first();
  return row ? json({ ok: true }) : fail('no_film', 404);
}

async function putPoster(c) {
  const id = c.url.searchParams.get('film') || '', size = Number(c.request.headers.get('Content-Length'));
  const film = await editable(c, id);
  if (!film) return fail('no_film', 404);
  if (!(size > 100 && size <= MAX_POSTER)) return fail('invalid_poster');
  const bytes = new Uint8Array(await c.request.arrayBuffer());
  if (bytes.length > MAX_POSTER || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return fail('invalid_poster');
  const key = `posters/${id}/${random(8)}.jpg`;
  await c.env.FILMS.put(key, bytes, { httpMetadata: { contentType: 'image/jpeg' } });
  if (!(await setFile(c, id, 'poster', key, film.poster).first())) { await c.env.FILMS.delete(key); return fail('not_editable', 409); }
  if (film.poster) await c.env.FILMS.delete(film.poster);
  return json({ ok: true });
}

async function posterImage(c, id) {
  const film = await c.env.DB.prepare(`SELECT poster, owner, review, listed FROM films WHERE id = ? AND poster IS NOT NULL`).bind(id).first();
  const live = film && (film.review === 'live' || (film.review === '' && film.listed));
  const may = film && (live || (c.user && (c.user.role === 'admin' || c.user.id === film.owner
    || await c.env.DB.prepare(`SELECT 1 FROM films f WHERE f.id = ?3 AND ${CAN_WATCH}`).bind(c.user.id, Date.now(), id).first())));
  if (!may) return fail('no_file', 404);
  const object = await c.env.FILMS.get(film.poster);
  if (!object) return fail('no_file', 404);
  return new Response(object.body, { headers: {
    'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': live ? 'public, max-age=3600' : 'private, no-store',
  } });
}

// A short note to the people concerned. If it fails, the page still shows everything
async function tell(c, to, subject, text) {
  for (const email of to) {
    if (!(await allowed(c, 'mail', 'all', MAILS_A_DAY, DAY))) return;
    try { await c.env.EMAIL.send({ from: FROM, to: email, subject, text }); } catch (e) { console.error('club: email not sent', e && e.code); }
  }
}

async function submitFilm(c) {
  const db = c.env.DB, id = String(c.body.id || '');
  if (c.body.agree !== true || c.body.cut !== CUT) return fail('cut_changed', 409);
  const film = await db.prepare(`UPDATE films SET review = 'sent', note = '', cut = ?, sent_at = ? WHERE id = ? AND owner = ? AND review IN ('draft', 'back')
    AND file IS NOT NULL AND poster IS NOT NULL AND synopsis != '' AND director != '' AND (rent IS NOT NULL OR buy IS NOT NULL) RETURNING title`).bind(CUT, Date.now(), id, c.user.id).first();
  if (!film) return fail('incomplete', 409);
  const open = await db.prepare(`SELECT id, file FROM uploads WHERE film_id = ?`).bind(id).all();
  for (const u of open.results) await dropUpload(c, u);
  if (await allowed(c, 'submit', c.user.id, 5, DAY)) await tell(c, admins(c.env).slice(0, 5), `Filme para aprovar: ${film.title}`, `${c.user.email} enviou "${film.title}" para a Cinemateca.\n\nVê e decide em ${SITE}/conta/admin/`);
  return json({ ok: true });
}

async function withdrawFilm(c) {
  const row = await c.env.DB.prepare(`UPDATE films SET review = 'draft', published = 0 WHERE id = ? AND owner = ? AND review IN ('sent', 'live') RETURNING id`).bind(String(c.body.id || ''), c.user.id).first();
  return row ? json({ ok: true }) : fail('no_film', 404);
}

// Admin: into the Cinemateca, or back to the director with a note. `sent_at`: only the version that was on the page
async function reviewFilm(c) {
  const b = c.body, db = c.env.DB, note = String(b.note || '').trim().slice(0, 1000), yes = b.ok === true;
  if (!yes && !note) return fail('no_note');
  const film = await db.prepare(`UPDATE films SET review = ?, note = ?, published = ? WHERE id = ? AND sent_at = ? AND review IN ('sent', ?) RETURNING title, owner`)
    .bind(yes ? 'live' : 'back', yes ? '' : note, yes ? 1 : 0, String(b.id || ''), Number(b.sent_at) || 0, yes ? 'sent' : 'live').first();
  if (!film) return fail('changed', 409);
  const owner = await db.prepare(`SELECT email FROM users WHERE id = ?`).bind(film.owner).first();
  if (owner) await tell(c, [owner.email], yes ? `${film.title} está na Cinemateca` : `${film.title}: precisa de alterações`,
    yes ? `O teu filme "${film.title}" foi aprovado e já aparece em ${SITE}/cinemateca/` : `Sobre o teu filme "${film.title}":\n\n${note}\n\nAltera e envia de novo em ${SITE}/conta/realizador/`);
  return json({ ok: true });
}

// What everyone sees in the Cinemateca: the house's listed films, then the directors'. The page already has some of the
// house's films, with their own texts and images: for those (same title, so same id) it only takes the price from here
async function cinemateca(c) {
  const what = `id, title, year, director, synopsis, minutes, rent, buy, poster`;
  const [house, films] = (await c.env.DB.batch([
    c.env.DB.prepare(`SELECT ${what} FROM films WHERE review = '' AND listed = 1 ORDER BY created_at`),
    c.env.DB.prepare(`SELECT ${what} FROM films WHERE review = 'live' AND published = 1 ORDER BY sent_at`),
  ])).map(r => r.results.map(f => ({ ...f, poster: f.poster && `/api/club/poster/${f.id}?v=${f.poster.slice(-20, -4)}` })));
  return json({ house, films }, 200, { 'Cache-Control': 'public, max-age=60' });
}

/* ── what the public does, for the admins ──
   Totals per film, with nothing about who: at most one a day per internet address (signed, see allowed), film and action. Admins don't count.
   open: its window in the Cinemateca. play: "Ver Agora" on a free film. Carts are in films.carted */

// Films written in the Cinemateca page itself: keep alike with `films` in public/cinemateca/index.html and PAGE in public/conta/sheet.js
const ON_PAGE = { 'inexistente': 'Inexistente', 'el-artista-comprendido': 'El Artista Comprendido', 'el-profesor': 'El Profesor', 'jay-gupta': 'Jay Gupta', 'firefly': 'Firefly', 'surprise': 'Surprise!' };
const FREE = ['inexistente', 'el-artista-comprendido', 'firefly'];
const PUBLIC = `((review = '' AND listed = 1) OR (review = 'live' AND published = 1))`;

async function firstToday(c, what, id) {
  const ip = address(c.request);
  if (c.user?.role === 'admin' || !(await allowed(c, what + '-ip', ip, 60, DAY)) || !(await allowed(c, what, `${id}|${ip}`, 1, DAY))) return false;
  await c.env.DB.prepare(`DELETE FROM limits WHERE since < ?`).bind(Date.now() - 2 * DAY).run();   // nothing about a visitor outlives its use
  return true;
}

async function countCart(c) {
  const id = String(c.body.id || '').slice(0, 120);
  const film = await c.env.DB.prepare(`SELECT id FROM films WHERE id = ? AND ${PUBLIC} AND (rent IS NOT NULL OR buy IS NOT NULL)`).bind(id).first();
  if (film && await firstToday(c, 'cart', id)) await c.env.DB.prepare(`UPDATE films SET carted = carted + 1 WHERE id = ?`).bind(id).run();
  return json({ ok: true });
}

async function countSeen(c) {
  const id = String(c.body.id || '').slice(0, 120), what = c.body.what;
  if (what !== 'open' && what !== 'play') return fail('invalid_request');
  const known = what === 'play' ? FREE.includes(id)
    : Object.hasOwn(ON_PAGE, id) || await c.env.DB.prepare(`SELECT id FROM films WHERE id = ? AND ${PUBLIC}`).bind(id).first();
  if (known && await firstToday(c, what, id)) {
    await c.env.DB.prepare(`INSERT INTO seen (film_id, what, n) VALUES (?, ?, 1) ON CONFLICT (film_id, what) DO UPDATE SET n = n + 1`).bind(id, what).run();
  }
  return json({ ok: true });
}

// One line per film the public can open, or could until it was taken down. null: that film has no such button
function interest(films, seen) {
  const n = (id, what) => seen.find(s => s.film_id === id && s.what === what)?.n || 0;
  const rows = Object.entries(ON_PAGE).map(([id, title]) => ({ id, title }));
  for (const f of films) if (!Object.hasOwn(ON_PAGE, f.id) && (f.review === 'live' || (!f.review && f.listed) || n(f.id, 'open') || f.carted)) rows.push({ id: f.id, title: f.title });
  return rows.map(r => ({ ...r, open: n(r.id, 'open'), play: FREE.includes(r.id) ? n(r.id, 'play') : null, cart: FREE.includes(r.id) ? null : films.find(f => f.id === r.id)?.carted || 0 }))
    .sort((a, b) => b.open - a.open);
}

/* ── addresses ── */

const POST = {
  'code': [askCode, 'all'], 'login': [logIn, 'all'], 'how': [howToEnter, 'all'], 'password-login': [passwordLogin, 'all'], 'cart': [countCart, 'all'], 'seen': [countSeen, 'all'], 'logout': [logOut, 'all'],
  'name': [setName, 'user'], 'password': [setPassword, 'user'], 'ticket/get': [getTicket, 'user'], 'ticket/drop': [dropTicket, 'user'], 'delete-account': [deleteAccount, 'user'],
  'admin/film': [saveFilm, 'admin'], 'admin/delete-film': [deleteFilm, 'admin'], 'admin/grant': [setGrant, 'admin'],
  'admin/role': [setRole, 'admin'], 'admin/review': [reviewFilm, 'admin'], 'admin/list': [listFilm, 'admin'],
  'admin/card': [setCard, 'admin'], 'admin/event': [saveEvent, 'admin'], 'admin/event-open': [switchEvent, 'admin'], 'admin/event-delete': [deleteEvent, 'admin'],
  'door/read': [readPass, 'door'], 'door/give': [giveItem, 'door'], 'door/undo': [takeBack, 'door'],
  'upload/start': [startUpload, 'maker'], 'upload/finish': [finishUpload, 'maker'],
  'director/film': [saveOwn, 'director'], 'director/prices': [setPrices, 'director'], 'director/submit': [submitFilm, 'director'],
  // whoever stops being a director can still take their films out
  'director/withdraw': [withdrawFilm, 'user'], 'director/delete': [deleteOwn, 'user'],
};
const PUT = { 'upload/part': [putPart, 'maker'], 'director/poster': [putPoster, 'director'], 'admin/poster': [putPoster, 'admin'] };
const MAY = { all: () => true, user: r => !!r, maker: r => r === 'admin' || r === 'director', director: r => r === 'director', admin: r => r === 'admin', door: (r, u) => r === 'admin' || !!u?.door };

export async function handleClub(request, env, url) {
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (url.protocol !== 'https:' && !local) return fail('not_secure', 403);   // api.js sends the visitor to https
  const path = url.pathname.slice('/api/club/'.length), method = request.method, waiting = missing(env);
  if (waiting.length) return path === 'me' ? json({ open: false, waiting }) : fail('closed', 503);
  const read = method === 'GET' || method === 'HEAD';
  // changes only from our own pages
  if (!read && request.headers.get('Origin') !== url.origin) return fail('wrong_origin', 403);

  try {
    const c = { request, env, url, key: await prepare(env), body: {} };
    await endTests(env.DB);
    c.user = await visitor(c);
    if (read) {
      if (path === 'me') return await me(c);
      const film = /^film\/([a-z0-9-]{1,120})$/.exec(path);
      if (film) return await filmVideo(c, film[1]);
      const poster = /^poster\/([a-z0-9-]{1,120})$/.exec(path);
      if (poster) return await posterImage(c, poster[1]);
      if (path === 'pass') return c.user ? await myPass(c) : fail('log_in', 401);
      if (path === 'door') return !c.user ? fail('log_in', 401) : MAY.door(c.user.role, c.user) ? await doorNow(c) : fail('no_access', 403);
      if (path === 'agenda') return await agenda(c);
      if (path === 'cinemateca') return await cinemateca(c);
      if (path === 'director') return c.user ? await ownFilms(c) : fail('log_in', 401);
      if (path === 'admin') return c.user?.role === 'admin' ? await adminList(c) : fail('no_access', c.user ? 403 : 401);
      return fail('not_found', 404);
    }
    const table = { POST, PUT }[method], route = table && Object.hasOwn(table, path) ? table[path] : null;
    if (!route) return fail('not_found', 404);
    if (route[1] !== 'all' && !c.user) return fail('log_in', 401);
    if (!MAY[route[1]](c.user?.role, c.user)) return fail('no_access', 403);
    if (method === 'POST') {
      if (Number(request.headers.get('Content-Length')) > 10000) return fail('invalid_request');
      try { c.body = await request.json(); } catch (e) { return fail('invalid_request'); }
      if (!c.body || typeof c.body !== 'object') return fail('invalid_request');
      // `as`: the account the page is showing. Another tab may have changed it
      if (c.user && c.body.as !== undefined && c.body.as !== c.user.email) return fail('other_account', 409);
    }
    return await route[0](c);
  } catch (err) {
    console.error('club:', path, err && err.message);
    return fail('try_again', 500);
  }
}
