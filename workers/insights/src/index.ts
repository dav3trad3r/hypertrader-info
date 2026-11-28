// POST /api/insights: one page event from the hypertrader.info SPA (src/lib/insights.ts).
// Stores it in D1 with the visitor's country and a daily-salted visitor hash; never
// the IP, never a cookie. See ../schema.sql for what each column holds.

interface Env {
  DB: D1Database;
}

const ORIGINS = new Set(['https://hypertrader.info', 'https://www.hypertrader.info']);
const EVENTS = new Set(['view', 'filter', 'day', 'leave']);
// crawlers, link unfurlers, uptime checks and scripts are not visitors
const NOT_A_PERSON = /bot|crawl|spider|slurp|headless|lighthouse|preview|curl|wget|python|httpclient|monitor|scan|fetch/i;
const PER_VISITOR_PER_DAY = 300;
const MAX_BODY = 2048;

const text = (v: unknown, max: number, pattern?: RegExp) =>
  typeof v === 'string' && v.length > 0 && v.length <= max && (!pattern || pattern.test(v)) ? v : null;
const int = (v: unknown, min: number, max: number) =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : null;

function device(ua: string): string {
  if (/iPad|Tablet/i.test(ua)) return 'tablet';
  if (/Mobi|Android|iPhone/i.test(ua)) return 'mobile';
  return 'desktop';
}

async function sha256(input: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/** Today's salt, made on first use; salts older than two days are deleted. */
async function saltFor(db: D1Database, day: string): Promise<string> {
  const hit = await db.prepare('SELECT salt FROM salts WHERE day = ?').bind(day).first<{ salt: string }>();
  if (hit) return hit.salt;
  const fresh = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
  const old = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10);
  await db.batch([
    db.prepare('INSERT OR IGNORE INTO salts (day, salt) VALUES (?, ?)').bind(day, fresh),
    db.prepare('DELETE FROM salts WHERE day < ?').bind(old),
  ]);
  const row = await db.prepare('SELECT salt FROM salts WHERE day = ?').bind(day).first<{ salt: string }>();
  return row?.salt ?? fresh;
}

async function record(env: Env, req: Request, body: Record<string, unknown>, ua: string, internal: boolean) {
  const day = new Date().toISOString().slice(0, 10);
  const ip = req.headers.get('CF-Connecting-IP') ?? '';
  const visitor = (await sha256(`${await saltFor(env.DB, day)}|${ip}|${ua}`)).slice(0, 16);

  const seen = await env.DB.prepare('SELECT COUNT(*) AS n FROM events WHERE visitor = ? AND day = ?')
    .bind(visitor, day)
    .first<{ n: number }>();
  if ((seen?.n ?? 0) >= PER_VISITOR_PER_DAY) return;

  const country = (req as Request & { cf?: { country?: string } }).cf?.country ?? null;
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
      country && /^[A-Z]{2}$/.test(country) ? country : null,
      device(ua),
      text(body.referrer, 120, /^[a-z0-9.-]+$/i),
      text(body.utm_source, 60),
      text(body.utm_medium, 60),
      text(body.utm_campaign, 60),
      internal ? 1 : 0,
    )
    .run();
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    if (req.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
    if (!ORIGINS.has(req.headers.get('Origin') ?? '')) return new Response(null, { status: 403 });

    const ua = req.headers.get('User-Agent') ?? '';
    // our own scripted checks say so in the user agent and are stored flagged, not dropped
    const internal = ua.includes('hypertrader-internal');
    if (!internal && NOT_A_PERSON.test(ua)) return new Response(null, { status: 204 });

    const raw = await req.text();
    if (raw.length > MAX_BODY) return new Response(null, { status: 413 });
    let body: Record<string, unknown>;
    try {
      body = JSON.parse(raw);
    } catch {
      return new Response(null, { status: 400 });
    }
    if (!body || typeof body !== 'object' || !EVENTS.has(body.event as string)) return new Response(null, { status: 400 });

    ctx.waitUntil(record(env, req, body, ua, internal).catch(() => {}));
    return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  },
};
