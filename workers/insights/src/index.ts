// hypertrader.info first-party data, stored in D1 (see ../schema.sql):
//   POST /api/insights                 one page event (src/lib/insights.ts); no IPs, no cookies
//   POST /api/waitlist                 join the bots waitlist (src/lib/waitlist.ts)
//   POST /api/waitlist/remove          delete an email from the list (the form on /privacy)
//   GET|POST /api/waitlist/unsubscribe the link in every email: a page with a button, so a
//                                      mail scanner opening the link does not unsubscribe anyone

interface Env {
  DB: D1Database;
}

const ORIGINS = new Set(['https://hypertrader.info', 'https://www.hypertrader.info']);
const EVENTS = new Set(['view', 'filter', 'day', 'leave', 'notify']);
// crawlers, link unfurlers, uptime checks and scripts are not visitors
const NOT_A_PERSON = /bot|crawl|spider|slurp|headless|lighthouse|preview|curl|wget|python|httpclient|monitor|scan|fetch/i;
const PER_VISITOR_PER_DAY = 300;
const WAITLIST_PER_HOUR = 6;
const MAX_BODY = 2048;
// what the sign-up form says next to the button; stored with each address
const CONSENT: Record<string, string> = {
  v1: 'Email me when HyperTrader bots finish their 90-day track records. Unsubscribe any time.',
};
const EMAIL = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[a-z]{2,}$/i;

const text = (v: unknown, max: number, pattern?: RegExp) =>
  typeof v === 'string' && v.length > 0 && v.length <= max && (!pattern || pattern.test(v)) ? v : null;
const int = (v: unknown, min: number, max: number) =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : null;
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const hex = (bytes: Uint8Array) => [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
const now = () => new Date().toISOString();

function device(ua: string): string {
  if (/iPad|Tablet/i.test(ua)) return 'tablet';
  if (/Mobi|Android|iPhone/i.test(ua)) return 'mobile';
  return 'desktop';
}

function countryOf(req: Request): string | null {
  const c = (req as Request & { cf?: { country?: string } }).cf?.country;
  return c && /^[A-Z]{2}$/.test(c) ? c : null;
}

async function sha256(input: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input))));
}

/** Today's salt, made on first use; salts older than two days are deleted. */
async function saltFor(db: D1Database, day: string): Promise<string> {
  const hit = await db.prepare('SELECT salt FROM salts WHERE day = ?').bind(day).first<{ salt: string }>();
  if (hit) return hit.salt;
  const fresh = hex(crypto.getRandomValues(new Uint8Array(16)));
  const old = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10);
  await db.batch([
    db.prepare('INSERT OR IGNORE INTO salts (day, salt) VALUES (?, ?)').bind(day, fresh),
    db.prepare('DELETE FROM salts WHERE day < ?').bind(old),
  ]);
  const row = await db.prepare('SELECT salt FROM salts WHERE day = ?').bind(day).first<{ salt: string }>();
  return row?.salt ?? fresh;
}

async function visitorOf(env: Env, req: Request): Promise<string> {
  const day = new Date().toISOString().slice(0, 10);
  const ip = req.headers.get('CF-Connecting-IP') ?? '';
  const ua = req.headers.get('User-Agent') ?? '';
  return (await sha256(`${await saltFor(env.DB, day)}|${ip}|${ua}`)).slice(0, 16);
}

async function readJson(req: Request): Promise<Record<string, unknown> | null> {
  const raw = await req.text();
  if (raw.length > MAX_BODY) return null;
  try {
    const body = JSON.parse(raw);
    return body && typeof body === 'object' ? body : null;
  } catch {
    return null;
  }
}

// ---- page events ----------------------------------------------------------------

async function record(env: Env, req: Request, body: Record<string, unknown>, ua: string, internal: boolean) {
  const day = new Date().toISOString().slice(0, 10);
  const visitor = await visitorOf(env, req);
  const seen = await env.DB.prepare('SELECT COUNT(*) AS n FROM events WHERE visitor = ? AND day = ?')
    .bind(visitor, day)
    .first<{ n: number }>();
  if ((seen?.n ?? 0) >= PER_VISITOR_PER_DAY) return;

  await env.DB.prepare(
    `INSERT INTO events (day, event, path, bot, value, seconds, scroll, visitor, session, country, device, referrer,
                         utm_source, utm_medium, utm_campaign, internal)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      day,
      body.event as string,
      text(body.path, 120, /^\//) ?? '/',
      text(body.bot, 60, /^[a-z0-9-]+$/),
      text(body.value, 60, /^[\w -]+$/),
      int(body.seconds, 0, 86_400),
      int(body.scroll, 0, 100),
      visitor,
      text(body.session, 40, /^[\w-]+$/),
      countryOf(req),
      device(ua),
      text(body.referrer, 120, /^[a-z0-9.-]+$/i),
      text(body.utm_source, 60),
      text(body.utm_medium, 60),
      text(body.utm_campaign, 60),
      internal ? 1 : 0,
    )
    .run();
}

async function insights(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const ua = req.headers.get('User-Agent') ?? '';
  // our own scripted checks say so in the user agent and are stored flagged, not dropped
  const internal = ua.includes('hypertrader-internal');
  if (!internal && NOT_A_PERSON.test(ua)) return new Response(null, { status: 204 });
  const body = await readJson(req);
  if (!body || !EVENTS.has(body.event as string)) return new Response(null, { status: 400 });
  ctx.waitUntil(record(env, req, body, ua, internal).catch(() => {}));
  return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
}

// ---- waitlist -------------------------------------------------------------------

/** Counts this attempt; false when the visitor is over the hourly limit. */
async function allowed(env: Env, req: Request, kind: string): Promise<boolean> {
  const visitor = await visitorOf(env, req);
  const hourAgo = new Date(Date.now() - 3600_000).toISOString();
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM attempts WHERE visitor = ? AND kind = ? AND at > ?')
    .bind(visitor, kind, hourAgo)
    .first<{ n: number }>();
  if ((n?.n ?? 0) >= WAITLIST_PER_HOUR) return false;
  await env.DB.batch([
    env.DB.prepare('INSERT INTO attempts (kind, visitor) VALUES (?, ?)').bind(kind, visitor),
    env.DB.prepare('DELETE FROM attempts WHERE at < ?').bind(new Date(Date.now() - 864e5).toISOString()),
  ]);
  return true;
}

async function join(req: Request, env: Env): Promise<Response> {
  const body = await readJson(req);
  if (!body) return json({ error: 'bad request' }, 400);
  // a field people never see; a form-filling bot fills it in and is quietly ignored
  if (typeof body.website === 'string' && body.website.trim()) return json({ ok: true });

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (email.length > 254 || !EMAIL.test(email)) return json({ error: 'email' }, 400);
  const consent = CONSENT[body.consent as string];
  if (!consent) return json({ error: 'consent' }, 400);
  const picked = Array.isArray(body.bots) ? body.bots.filter(b => typeof b === 'string' && /^[a-z0-9-]{2,40}$/.test(b)).slice(0, 32) : [];
  const source = body.source === 'card' ? 'card' : 'page';

  if (!(await allowed(env, req, 'join'))) return json({ error: 'slow down' }, 429);

  const existing = await env.DB.prepare('SELECT bots FROM waitlist WHERE email = ?').bind(email).first<{ bots: string }>();
  const bots = [...new Set([...(existing?.bots ? existing.bots.split(',') : []), ...picked])].join(',');
  const at = now();
  await env.DB.prepare(
    `INSERT INTO waitlist (email, bots, source, consent, consent_at, created_at, updated_at, country, unsub_token)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(email) DO UPDATE SET bots = excluded.bots, consent = excluded.consent, consent_at = excluded.consent_at,
       updated_at = excluded.updated_at, unsubscribed_at = NULL`,
  )
    .bind(email, bots, source, consent, at, at, at, countryOf(req), hex(crypto.getRandomValues(new Uint8Array(16))))
    .run();
  return json({ ok: true });
}

async function remove(req: Request, env: Env): Promise<Response> {
  const body = await readJson(req);
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!email || email.length > 254) return json({ error: 'email' }, 400);
  if (!(await allowed(env, req, 'remove'))) return json({ error: 'slow down' }, 429);
  await env.DB.prepare('DELETE FROM waitlist WHERE email = ?').bind(email).run();
  // the same answer either way, so the form can't be used to test who is on the list
  return json({ ok: true });
}

function page(title: string, body: string): Response {
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${title} | HyperTrader</title>
<style>
:root{--bg:#f7f7f5;--card:#fff;--text:#1d1d1b;--muted:#6b6b66;--border:#e2e2dc;--accent:#2a9d8f}
@media (prefers-color-scheme:dark){:root{--bg:#0d1117;--card:#161b22;--text:#e6edf3;--muted:#8b949e;--border:#30363d;--accent:#4fd1c5}}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:16px;box-sizing:border-box;background:var(--bg);color:var(--text);font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
main{background:var(--card);border:1px solid var(--border);border-radius:12px;padding:24px;max-width:380px;width:100%}
h1{font-size:20px;margin:0 0 8px}p{color:var(--muted);margin:0 0 16px}
button{font:inherit;padding:9px 14px;border:0;border-radius:8px;background:var(--accent);color:#0d1117;cursor:pointer;width:100%}
a{color:var(--accent)}
</style></head><body><main>${body}</main></body></html>`,
    { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } },
  );
}

async function unsubscribe(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  if (req.method === 'GET') {
    const t = (url.searchParams.get('t') ?? '').replace(/[^a-f0-9]/g, '').slice(0, 64);
    return page(
      'Unsubscribe',
      `<h1>Unsubscribe</h1><p>Stop emails about the HyperTrader bots waitlist?</p>
<form method="post"><input type="hidden" name="t" value="${t}"><button type="submit">Unsubscribe</button></form>`,
    );
  }
  const form = await req.formData().catch(() => null);
  const t = String(form?.get('t') ?? '').replace(/[^a-f0-9]/g, '').slice(0, 64);
  if (t) {
    await env.DB.prepare('UPDATE waitlist SET unsubscribed_at = ? WHERE unsub_token = ? AND unsubscribed_at IS NULL')
      .bind(now(), t)
      .run();
  }
  return page(
    'Unsubscribed',
    `<h1>You're unsubscribed</h1><p>We won't email you about the bots again. To delete your address completely, use the form on our <a href="https://hypertrader.info/privacy">privacy page</a>.</p>`,
  );
}

// ---- router ---------------------------------------------------------------------

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const { pathname } = new URL(req.url);

    if (pathname === '/api/waitlist/unsubscribe') {
      if (req.method !== 'GET' && req.method !== 'POST') return new Response(null, { status: 405 });
      if (req.method === 'POST' && !ORIGINS.has(req.headers.get('Origin') ?? '')) return new Response(null, { status: 403 });
      return unsubscribe(req, env);
    }

    if (req.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
    if (!ORIGINS.has(req.headers.get('Origin') ?? '')) return new Response(null, { status: 403 });

    if (pathname === '/api/insights') return insights(req, env, ctx);
    if (pathname === '/api/waitlist') return join(req, env);
    if (pathname === '/api/waitlist/remove') return remove(req, env);
    return new Response('Not found', { status: 404 });
  },
};
