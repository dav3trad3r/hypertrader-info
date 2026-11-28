// hypertrader.info/api/bots/public/{bots,ws} -> <FEED_ORIGIN>/public/{bots,ws}.
// Nothing else is passed on, so the dashboard's private pages stay out of reach.

interface Env {
  FEED_ORIGIN: string;
}

const PATHS = new Set(['/api/bots/public/bots', '/api/bots/public/ws']);

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (!PATHS.has(url.pathname)) return new Response('Not found', { status: 404 });
    if (req.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET' } });
    if (!env.FEED_ORIGIN) return new Response('Feed not configured', { status: 503 });

    const upstream = env.FEED_ORIGIN.replace(/\/$/, '') + url.pathname.replace(/^\/api\/bots/, '');

    if (url.pathname.endsWith('/ws')) {
      if (req.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
        return new Response('Expected a WebSocket', { status: 426 });
      }
      // hands back the upstream 101 and its socket; the visitor's Origin goes along for the check there
      return fetch(upstream, req);
    }

    const res = await fetch(upstream, {
      headers: { Accept: 'application/json', Origin: `https://${url.hostname}` },
      cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': 30, '300-599': 0 } },
    });
    const out = new Response(res.body, res);
    out.headers.set('Cache-Control', res.ok ? 'public, max-age=30' : 'no-store');
    out.headers.delete('Access-Control-Allow-Origin');
    out.headers.delete('Vary');
    return out;
  },
};
