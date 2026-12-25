import { handleClub } from './club.js';

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // Handle newsletter subscription
    if (url.pathname === '/api/subscribe') {
      return handleSubscribe(request, env);
    }

    // Accounts, private films and uploads: src/club.js
    if (url.pathname.startsWith('/api/club/')) {
      return handleClub(request, env, url);
    }

    // /surprise: password check, and the files behind it (see wrangler.jsonc run_worker_first)
    if (url.pathname === '/surprise/unlock') {
      return handleSurpriseUnlock(request, env, url);
    }
    if (url.pathname.startsWith('/surprise/clips/') || url.pathname.startsWith('/surprise/thumbs/')) {
      return handleSurpriseAsset(request, env);
    }

    // /posts: the whole page is behind the same password as /surprise
    if (url.pathname === '/posts' || url.pathname.startsWith('/posts/')) {
      return handlePosts(request, env, url);
    }

    // All other requests: serve static assets
    return env.ASSETS.fetch(request);
  }
};

/* ──────────────────────────────────────────────────────────────
   /surprise — password gate

   The page itself (public/surprise/index.html) is public and only shows a lock screen.
   What is protected are the clips and thumbnails: the Worker only serves
   /surprise/clips/* and /surprise/thumbs/* to browsers that carry a cookie that
   POST /surprise/unlock hands out after a correct password.

   Password: "lala", any capitalization. Change it by editing the default below, or set a
   SURPRISE_PASSWORD secret in Cloudflare (use type Secret so it survives deploys). Optionally set a
   SURPRISE_SECRET secret, a long random string, so the cookie can't be worked out from this file.

   The "download the clips" link (SwissTransfer) is not written in the page: this Worker hands it to
   the page only after the password was accepted, so it can't be read from the public HTML.
   Links expire, so when it does, change SURPRISE_DEFAULT_DOWNLOAD_URL below (or set a
   SURPRISE_DOWNLOAD_URL secret).
   ────────────────────────────────────────────────────────────── */

const SURPRISE_DEFAULT_PASSWORD = 'lala';
const SURPRISE_DEFAULT_DOWNLOAD_URL = 'https://www.swisstransfer.com/dl/01a14efc-0e4b-714e-bb47-9f3faf77996b';
const SURPRISE_COOKIE = 'surprise_pass';
const SURPRISE_COOKIE_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

const normalizePassword = s => String(s == null ? '' : s).trim().toLowerCase();

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extraHeaders },
  });
}

// The cookie value: an HMAC that only this Worker can produce.
async function surpriseToken(env, message = 'surprise-unlocked') {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw', enc.encode(env.SURPRISE_SECRET || 'benares-surprise-v1'),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, '0')).join('');
}

function sameString(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function readCookie(request, name) {
  const header = request.headers.get('Cookie') || '';
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

const surpriseDownloadUrl = env => env.SURPRISE_DOWNLOAD_URL || SURPRISE_DEFAULT_DOWNLOAD_URL;

async function isSurpriseUnlocked(request, env) {
  const cookie = readCookie(request, SURPRISE_COOKIE);
  return !!cookie && sameString(cookie, await surpriseToken(env));
}

async function handleSurpriseUnlock(request, env, url) {
  // GET: is this browser already unlocked?
  if (request.method === 'GET') {
    return (await isSurpriseUnlocked(request, env))
      ? jsonResponse({ ok: true, downloadUrl: surpriseDownloadUrl(env) })
      : jsonResponse({ ok: false });
  }
  if (request.method !== 'POST') {
    return jsonResponse({ ok: false }, 405, { Allow: 'GET, POST' });
  }

  let password = '';
  try {
    password = (await request.json()).password;
  } catch {
    return jsonResponse({ ok: false }, 400);
  }

  const expected = normalizePassword(env.SURPRISE_PASSWORD || SURPRISE_DEFAULT_PASSWORD);
  if (!sameString(normalizePassword(password), expected)) {
    return jsonResponse({ ok: false }, 401);
  }

  const cookie = [
    `${SURPRISE_COOKIE}=${await surpriseToken(env)}`,
    'Path=/surprise',
    `Max-Age=${SURPRISE_COOKIE_MAX_AGE}`,
    'HttpOnly',
    'SameSite=Lax',
    url.protocol === 'https:' ? 'Secure' : '',
  ].filter(Boolean).join('; ');
  return jsonResponse({ ok: true, downloadUrl: surpriseDownloadUrl(env) }, 200, { 'Set-Cookie': cookie });
}

async function handleSurpriseAsset(request, env) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  if (!(await isSurpriseUnlocked(request, env))) {
    return new Response('Locked', { status: 403, headers: { 'Cache-Control': 'no-store' } });
  }
  return withRange(request, await env.ASSETS.fetch(request));
}

/* ──────────────────────────────────────────────────────────────
   /posts — the team's Instagram tool, behind the same password as /surprise

   Without the cookie nothing under /posts/ is served, only the lock screen (public/posts/lock.html).
   Files added to public/posts/ are protected by this too. The GitHub repository is public, though:
   whatever is committed can be read there.
   ────────────────────────────────────────────────────────────── */

const POSTS_COOKIE = 'posts_pass';

async function handlePosts(request, env, url) {
  const token = await surpriseToken(env, 'posts-unlocked');

  if (url.pathname === '/posts/unlock') {
    if (request.method !== 'POST') return jsonResponse({ ok: false }, 405, { Allow: 'POST' });
    let password = '';
    try {
      password = (await request.json()).password;
    } catch {
      return jsonResponse({ ok: false }, 400);
    }
    if (!sameString(normalizePassword(password), normalizePassword(env.SURPRISE_PASSWORD || SURPRISE_DEFAULT_PASSWORD))) {
      return jsonResponse({ ok: false }, 401);
    }
    const secure = url.protocol === 'https:' ? '; Secure' : '';
    return jsonResponse({ ok: true }, 200, {
      'Set-Cookie': `${POSTS_COOKIE}=${token}; Path=/posts; Max-Age=${SURPRISE_COOKIE_MAX_AGE}; HttpOnly; SameSite=Lax${secure}`,
    });
  }

  const cookie = readCookie(request, POSTS_COOKIE);
  const open = !!cookie && sameString(cookie, token);
  const isPage = ['/posts', '/posts/', '/posts/index', '/posts/index.html'].includes(url.pathname);
  if (!open && !isPage) return new Response('Locked', { status: 403, headers: { 'Cache-Control': 'no-store' } });

  // A new request, so the browser's "not modified" headers cannot mix the lock screen up with the page
  const res = open ? await env.ASSETS.fetch(request) : await env.ASSETS.fetch(new Request(new URL('/posts/lock', url)));
  const headers = new Headers(res.headers);
  headers.set('Cache-Control', open && !isPage ? 'private, no-cache' : 'no-store');
  headers.set('X-Robots-Tag', 'noindex');
  if (!open) headers.delete('ETag');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

// Serve an asset response, honouring a single "Range: bytes=a-b" request. Browsers seek in video
// with Range, and iOS Safari only plays video from servers that answer it with 206. If the assets
// service already answered with 206 (or anything but 200) the response is passed through as is.
async function withRange(request, res) {
  const headers = new Headers(res.headers);
  headers.set('Accept-Ranges', 'bytes');
  // behind a password: browsers may keep it for a week, shared caches must not
  if (res.ok) headers.set('Cache-Control', 'private, max-age=604800');

  const m = /^bytes=(\d*)-(\d*)$/.exec((request.headers.get('Range') || '').trim());
  if (res.status !== 200 || request.method === 'HEAD' || !m || (m[1] === '' && m[2] === '')) {
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  }

  const buf = await res.arrayBuffer();
  const size = buf.byteLength;
  let start, end;
  if (m[1] === '') {                       // "-500": the last 500 bytes
    start = Math.max(0, size - Number(m[2]));
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  if (start >= size || start > end) {
    headers.set('Content-Range', `bytes */${size}`);
    return new Response(null, { status: 416, headers });
  }
  headers.set('Content-Range', `bytes ${start}-${end}/${size}`);
  headers.set('Content-Length', String(end - start + 1));
  return new Response(buf.slice(start, end + 1), { status: 206, headers });
}

/* ──────────────────────────────────────────────────────────────
   /api/subscribe — newsletter sign-up (Mailchimp)

   The page (public/contactos/index.html) translates these answers; Mailchimp's own texts never
   leave this Worker:
     200 { ok: true }                  subscribed (now, or already before)
     200 { ok: true, pending: true }   had left the list: Mailchimp sends an email to confirm
     400 { error: 'invalid_email' }    400 { error: 'invalid_request' }
     409 { error: 'compliance' }       only the person can come back, through Mailchimp's own form
     502 { error: 'try_again' }        anything else
   ────────────────────────────────────────────────────────────── */

const EMAIL_MAX_LENGTH = 254;

// Mailchimp's id for a member: MD5 of the lowercase address
async function memberId(email) {
  const hash = await crypto.subtle.digest('MD5', new TextEncoder().encode(email.toLowerCase()));
  return [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('');
}

// One Mailchimp call. Throws on network failures and on replies that are not JSON.
async function mailchimp(env, method, path, body) {
  const res = await fetch(
    `https://${env.MAILCHIMP_SERVER}.api.mailchimp.com/3.0/lists/${env.MAILCHIMP_LIST_ID}/members${path}`,
    {
      method,
      headers: {
        'Authorization': `Bearer ${env.MAILCHIMP_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: body && JSON.stringify(body),
    }
  );
  const data = (await res.json()) || {};
  return { ok: res.ok, status: res.status, title: data.title, member: data.status };
}

function subscribeError(reply) {
  if (reply.title === 'Invalid Resource') return jsonResponse({ error: 'invalid_email' }, 400);
  if (reply.title === 'Member In Compliance State') return jsonResponse({ error: 'compliance' }, 409);
  console.error('subscribe: Mailchimp answered', reply.status, reply.title);
  return jsonResponse({ error: 'try_again' }, 502);
}

async function handleSubscribe(request, env) {
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'invalid_request' }, 405, { Allow: 'POST' });
  }

  let email;
  try {
    email = (await request.json()).email;
  } catch {
    return jsonResponse({ error: 'invalid_request' }, 400);
  }
  if (typeof email === 'string') email = email.trim();
  if (typeof email !== 'string' || email.length > EMAIL_MAX_LENGTH || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return jsonResponse({ error: 'invalid_email' }, 400);
  }

  if (!env.MAILCHIMP_API_KEY) {
    console.error('subscribe: MAILCHIMP_API_KEY is not set');
    return jsonResponse({ error: 'try_again' }, 502);
  }

  try {
    const added = await mailchimp(env, 'POST', '', { email_address: email, status: 'subscribed' });
    if (added.ok) return jsonResponse({ ok: true });
    if (added.title !== 'Member Exists') return subscribeError(added);

    // Already in the list, but maybe as someone who left it
    const path = `/${await memberId(email)}`;
    const found = await mailchimp(env, 'GET', path);
    if (!found.ok) return subscribeError(found);
    if (found.member === 'subscribed') return jsonResponse({ ok: true });
    if (found.member === 'pending') return jsonResponse({ ok: true, pending: true });

    // 'pending' makes Mailchimp send a confirmation email
    const updated = await mailchimp(env, 'PATCH', path, { status: 'pending' });
    return updated.ok ? jsonResponse({ ok: true, pending: true }) : subscribeError(updated);
  } catch (err) {
    console.error('subscribe: no usable answer from Mailchimp:', err && err.name);
    return jsonResponse({ error: 'try_again' }, 502);
  }
}
