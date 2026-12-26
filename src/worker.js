import { handleClub, isAdmin, underLimit } from './club.js';

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // Handle newsletter subscription
    if (url.pathname === '/api/subscribe') {
      return handleSubscribe(request, env, url);
    }

    // Accounts, private films and uploads: src/club.js
    if (url.pathname.startsWith('/api/club/')) {
      return handleClub(request, env, url);
    }

    // /surprise: is this an admin, and the files behind the lock (see wrangler.jsonc run_worker_first)
    if (url.pathname === '/surprise/unlock') {
      return handleSurpriseUnlock(request, env, url);
    }
    if (url.pathname.startsWith('/surprise/clips/') || url.pathname.startsWith('/surprise/thumbs/')) {
      return handleSurpriseAsset(request, env, url);
    }

    // /posts: the whole page is for admins only
    if (url.pathname === '/posts' || url.pathname.startsWith('/posts/')) {
      return handlePosts(request, env, url);
    }

    // All other requests: serve static assets
    return env.ASSETS.fetch(request);
  }
};

/* ──────────────────────────────────────────────────────────────
   /surprise — video editor for admins of the site (accounts: src/club.js)

   The page itself (public/surprise/index.html) is public and only shows a lock screen.
   What is protected are the clips and thumbnails: the Worker only serves /surprise/clips/* and
   /surprise/thumbs/* to an admin logged in at /conta/. GET /surprise/unlock tells the page whether to open.

   The "download the clips" link (SwissTransfer) is not written in the page: this Worker hands it to
   the page only when an admin is asking, so it can't be read from the public HTML.
   Links expire, so when it does, change SURPRISE_DEFAULT_DOWNLOAD_URL below (or set a
   SURPRISE_DOWNLOAD_URL secret).
   ────────────────────────────────────────────────────────────── */

const SURPRISE_DEFAULT_DOWNLOAD_URL = 'https://www.swisstransfer.com/dl/01a14efc-0e4b-714e-bb47-9f3faf77996b';
function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extraHeaders },
  });
}

const surpriseDownloadUrl = env => env.SURPRISE_DOWNLOAD_URL || SURPRISE_DEFAULT_DOWNLOAD_URL;

async function handleSurpriseUnlock(request, env, url) {
  if (request.method !== 'GET') return jsonResponse({ ok: false }, 405, { Allow: 'GET' });
  return (await isAdmin(request, env, url)) ? jsonResponse({ ok: true, downloadUrl: surpriseDownloadUrl(env) }) : jsonResponse({ ok: false });
}

async function handleSurpriseAsset(request, env, url) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  if (!(await isAdmin(request, env, url))) {
    return new Response('Locked', { status: 403, headers: { 'Cache-Control': 'no-store' } });
  }
  return withRange(request, await env.ASSETS.fetch(request));
}

/* ──────────────────────────────────────────────────────────────
   /posts — the team's Instagram tool, for admins of the site (accounts: src/club.js)

   Without an admin's session nothing under /posts/ is served, only the lock screen (public/posts/lock.html).
   Files added to public/posts/ are protected by this too. The GitHub repository is public, though:
   whatever is committed can be read there.
   ────────────────────────────────────────────────────────────── */

async function handlePosts(request, env, url) {
  const open = await isAdmin(request, env, url);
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
  // for admins only: browsers may keep it for a week, shared caches must not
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
     200 { ok: true, pending: true }   Mailchimp sends an email to confirm. Nobody joins without pressing its button
     200 { ok: true }                  was already subscribed
     400 { error: 'invalid_email' }    400 { error: 'invalid_request' }
     409 { error: 'compliance' }       only the person can come back, through Mailchimp's own form
     403 { error: 'invalid_request' }  the form of another website
     429 { error: 'too_many' }         see underLimit() in club.js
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

async function handleSubscribe(request, env, url) {
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'invalid_request' }, 405, { Allow: 'POST' });
  }

  if (request.headers.get('Origin') !== url.origin) return jsonResponse({ error: 'invalid_request' }, 403);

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

  if (!(await underLimit(request, env, email))) return jsonResponse({ error: 'too_many' }, 429);

  try {
    const added = await mailchimp(env, 'POST', '', { email_address: email, status: 'pending' });
    if (added.ok) return jsonResponse({ ok: true, pending: true });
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
