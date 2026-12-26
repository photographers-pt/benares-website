/* ──────────────────────────────────────────────────────────────
   /api/club/* — accounts, private films and the admin's uploads

   Pages: public/conta/ (log in, my films) and public/conta/admin/ (films, uploads, people).
   Nothing is sold here: there is no price, basket or payment in this file.

   CLOSED until all of this exists; until then every page says "Brevemente":
     DB              D1 database, made by hand in Cloudflare; its id goes in wrangler.jsonc
     FILMS           R2 bucket benares-films, EU jurisdiction (wrangler.jsonc)
     EMAIL           Cloudflare Email Sending (wrangler.jsonc). Needs the Workers Paid plan and thebenaresclub.com added
                     under Email Sending. To change service, edit sendCode() only
     ADMIN_EMAILS    secret: who is admin, separated by commas. A secret because this repository is public
     CLUB_OPEN       'yes' in wrangler.jsonc: the switch. Anything else keeps it closed

   Log in: a 6-digit code by email, 10 minutes, 5 tries, one use. There are no passwords.
   A code only works in the browser that asked for it, so a stranger can't use up or cancel someone else's.
   The browser gets a random token in an HttpOnly cookie; the database keeps only its hash.

   Films: the file is sent in pieces (R2 multipart) and only served by filmVideo(), which checks the
   visitor on every request. Who may watch: admins; everyone logged in when access is 'members';
   people with a row in `grants` when it is 'private'. Renting and buying will add rows to `grants`.
   ────────────────────────────────────────────────────────────── */

const FROM = { email: 'conta@thebenaresclub.com', name: 'Club Benares' };   // also in wrangler.jsonc
const SESSION_DAYS = 30;
const CODE_MINUTES = 10;
const CODE_TRIES = 5;
const MAILS_A_DAY = 90;                      // about 2,700 a month: Cloudflare includes 3,000, then charges
const MAILS_NEW = 60;                        // of those, for emails without an account, so strangers can't use them all up
const PART = 16 * 1024 * 1024;               // Cloudflare refuses requests over 100 MB; R2 wants equal pieces of 5 MB or more
const MAX_FILM = 60 * 1024 * 1024 * 1024;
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
  `CREATE TABLE IF NOT EXISTS grants (user_id TEXT NOT NULL, film_id TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'gift', until INTEGER, created_at INTEGER NOT NULL, PRIMARY KEY (user_id, film_id, kind))`,
];

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers },
});
const fail = (error, status = 400) => json({ error }, status);
const hex = bytes => [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('');
const random = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha256 = async text => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
const admins = env => String(env.ADMIN_EMAILS || '').split(/[,;\s]+/).map(s => s.trim().toLowerCase()).filter(Boolean);

function same(a, b) {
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
      await env.DB.batch(TABLES.map(sql => env.DB.prepare(sql)));
      await env.DB.prepare(`INSERT OR IGNORE INTO settings (key, value) VALUES ('signing', ?)`).bind(random(32)).run();
      const row = await env.DB.prepare(`SELECT value FROM settings WHERE key = 'signing'`).first();
      return crypto.subtle.importKey('raw', new TextEncoder().encode(row.value), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    })();
    setup.catch(() => { setup = null; });    // try again on the next request
  }
  return setup;
}
const sign = async (key, text) => hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)));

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
    `SELECT u.id, u.email, u.name, u.role FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.hash = ? AND s.expires_at > ?`
  ).bind(await sha256(t), Date.now()).first();
  if (user && admins(c.env).includes(user.email)) user.role = 'admin';
  return user;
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
  const ok = await allowed(c, 'code-ip', ip, 20, HOUR) && await allowed(c, 'code-ip-day', ip, 40, DAY)
    && await allowed(c, 'code-one', `${inbox}|${ip}`, 5, HOUR) && await allowed(c, 'code-inbox', inbox, boss ? 20 : 10, DAY)
    && (known || await allowed(c, 'mail-new', 'all', MAILS_NEW, DAY)) && await allowed(c, 'mail', 'all', MAILS_A_DAY, DAY);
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
  if (!(await allowed(c, 'login-ip', address(c.request), 40, HOUR))) return fail('too_many', 429);
  const browser = await sha256(token(c.request, c.url, 'club-ask'));
  // the try is counted before the code is compared, so tries sent at the same time count too
  const row = await db.prepare(`UPDATE codes SET tries = tries + 1 WHERE email = ? AND browser = ? AND expires_at > ? AND tries < ? RETURNING hash`)
    .bind(email, browser, now, CODE_TRIES).first();
  if (!row) return fail('code_over', 401);           // expired, used, or too many tries. Only about this browser's own code
  if (!same(row.hash, await sign(c.key, `${email}|${code}`))) return fail('wrong_code', 401);
  if (!(await db.prepare(`DELETE FROM codes WHERE email = ? AND browser = ? AND hash = ? RETURNING email`).bind(email, browser, row.hash).first())) return fail('wrong_code', 401);

  const first = await db.prepare(`INSERT OR IGNORE INTO users (id, email, created_at) VALUES (?, ?, ?) RETURNING id`).bind(random(12), email, now).first();
  const user = await db.prepare(`SELECT id FROM users WHERE email = ?`).bind(email).first();
  const t = random(32);
  await db.prepare(`INSERT INTO sessions (hash, user_id, expires_at) VALUES (?, ?, ?)`).bind(await sha256(t), user.id, now + SESSION_DAYS * DAY).run();
  return json({ ok: true, first: !!first }, 200, { 'Set-Cookie': cookie(c.url, t, SESSION_DAYS * DAY / 1000) });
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
  await db.batch([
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
  // admins see every film that has a file, also the hidden ones
  const films = c.user.role === 'admin' ? await c.env.DB.prepare(
    `SELECT id, title, year, NULL AS until, published = 0 AS hidden FROM films WHERE file IS NOT NULL ORDER BY created_at DESC`
  ).all() : await c.env.DB.prepare(
    `SELECT f.id, f.title, f.year, (SELECT CASE WHEN SUM(g.until IS NULL) > 0 THEN NULL ELSE MAX(g.until) END FROM grants g
       WHERE g.film_id = f.id AND g.user_id = ?1 AND f.access = 'private') AS until
     FROM films f WHERE ${CAN_WATCH} ORDER BY f.created_at DESC`
  ).bind(c.user.id, Date.now()).all();
  const { email, name, role } = c.user;
  return json({ open: true, user: { email, name, role }, films: films.results });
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
    : await db.prepare(`SELECT f.file, f.size FROM films f WHERE f.id = ?3 AND ${CAN_WATCH}`).bind(c.user.id, Date.now(), id).first();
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
  const [films, users, grants, uploads] = await db.batch([
    db.prepare(`SELECT id, title, year, access, published, size, file IS NOT NULL AS ready FROM films ORDER BY created_at DESC`),
    db.prepare(`SELECT id, email, name, role, created_at FROM users ORDER BY created_at DESC LIMIT 500`),
    db.prepare(`SELECT g.film_id, g.until, g.kind, u.email FROM grants g JOIN users u ON u.id = g.user_id ORDER BY u.email`),
    db.prepare(`SELECT id, film_id, size FROM uploads`),
  ]);
  const boss = admins(c.env);
  return json({
    films: films.results, grants: grants.results, uploads: uploads.results,
    users: users.results.map(u => ({ ...u, role: boss.includes(u.email) ? 'admin' : u.role })),
  });
}

async function saveFilm(c) {
  const b = c.body, db = c.env.DB, title = String(b.title || '').trim().slice(0, 120), year = String(b.year || '').trim().slice(0, 4);
  if (!title || (year && !/^\d{4}$/.test(year))) return fail('invalid_film');
  const access = b.access === 'members' ? 'members' : 'private', published = b.published ? 1 : 0;
  if (b.id) {
    // only over what the page was showing, so an old tab can't undo someone's change
    const was = b.was || {};
    const row = await db.prepare(`UPDATE films SET title = ?, year = ?, access = ?, published = ? WHERE id = ? AND title = ? AND year = ? AND access = ? AND published = ? RETURNING id`)
      .bind(title, year, access, published, String(b.id), String(was.title), String(was.year), String(was.access), was.published ? 1 : 0).first();
    return row ? json({ ok: true, id: row.id }) : fail('changed', 409);
  }
  const id = title.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (!id) return fail('invalid_film');
  const row = await db.prepare(`INSERT OR IGNORE INTO films (id, title, year, access, published, created_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id`)
    .bind(id, title, year, access, published, Date.now()).first();
  return row ? json({ ok: true, id }) : fail('film_exists', 409);
}

async function deleteFilm(c) {
  const db = c.env.DB, id = String(c.body.id || '');
  const film = await db.prepare(`SELECT file FROM films WHERE id = ?`).bind(id).first();
  if (!film) return fail('no_film', 404);
  const open = await db.prepare(`SELECT id, file FROM uploads WHERE film_id = ?`).bind(id).all();
  for (const u of open.results) await dropUpload(c, u);
  await db.batch([db.prepare(`DELETE FROM grants WHERE film_id = ?`).bind(id), db.prepare(`DELETE FROM films WHERE id = ?`).bind(id)]);
  if (film.file) await c.env.FILMS.delete(film.file);
  return json({ ok: true });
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

async function dropUpload(c, upload) {
  try { await c.env.FILMS.resumeMultipartUpload(upload.file, upload.id).abort(); } catch (e) { /* already gone; R2 also clears them after 7 days */ }
  await c.env.DB.batch([
    c.env.DB.prepare(`DELETE FROM parts WHERE upload_id = ?`).bind(upload.id), c.env.DB.prepare(`DELETE FROM uploads WHERE id = ?`).bind(upload.id),
  ]);
}

async function startUpload(c) {
  const db = c.env.DB, film = String(c.body.film || ''), size = Number(c.body.size), mark = String(c.body.mark || '').slice(0, 300);
  if (!Number.isSafeInteger(size) || size < 12 || size > MAX_FILM) return fail('invalid_size');
  if (!(await db.prepare(`SELECT id FROM films WHERE id = ?`).bind(film).first())) return fail('no_film', 404);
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
  if (!upload) return fail('no_upload', 404);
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
  if (!upload) return fail('no_upload', 404);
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
  const film = await db.prepare(`SELECT file FROM films WHERE id = ?`).bind(upload.film_id).first();
  const good = isMp4 && head.size === upload.size && film;
  const done = [db.prepare(`DELETE FROM parts WHERE upload_id = ?`).bind(id), db.prepare(`DELETE FROM uploads WHERE id = ?`).bind(id)];
  if (good) done.unshift(db.prepare(`UPDATE films SET file = ?, size = ? WHERE id = ?`).bind(upload.file, upload.size, upload.film_id));
  await db.batch(done);
  if (!good) { await c.env.FILMS.delete(upload.file); return fail('not_mp4', 422); }
  if (film.file && film.file !== upload.file) await c.env.FILMS.delete(film.file);
  return json({ ok: true });
}

/* ── addresses ── */

const POST = {
  'code': [askCode, 'all'], 'login': [logIn, 'all'], 'logout': [logOut, 'all'],
  'name': [setName, 'user'], 'delete-account': [deleteAccount, 'user'],
  'admin/film': [saveFilm, 'admin'], 'admin/delete-film': [deleteFilm, 'admin'], 'admin/grant': [setGrant, 'admin'],
  'admin/role': [setRole, 'admin'], 'admin/upload/start': [startUpload, 'admin'], 'admin/upload/finish': [finishUpload, 'admin'],
};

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
    c.user = await visitor(c);
    if (read) {
      if (path === 'me') return await me(c);
      const film = /^film\/([a-z0-9-]{1,120})$/.exec(path);
      if (film) return await filmVideo(c, film[1]);
      if (path === 'admin') return c.user?.role === 'admin' ? await adminList(c) : fail('no_access', c.user ? 403 : 401);
      return fail('not_found', 404);
    }
    const route = method === 'PUT' && path === 'admin/upload/part' ? [putPart, 'admin'] : method === 'POST' && Object.hasOwn(POST, path) ? POST[path] : null;
    if (!route) return fail('not_found', 404);
    if (route[1] !== 'all' && !c.user) return fail('log_in', 401);
    if (route[1] === 'admin' && c.user.role !== 'admin') return fail('no_access', 403);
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
