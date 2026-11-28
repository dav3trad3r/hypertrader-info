import { useEffect, useRef, useState } from 'react';
import { BOTS, SNAPSHOT_AS_OF, applyTick, buildBots, type Bot, type BotSnapshot } from '@/lib/botsCatalog';
import { isPageHidden, onPageVisible } from '@/lib/visibility';

// The bot dashboard's public feed (nagano-agent dashboard/server.py, /public/*):
// figures only, no positions or settings. Production goes through the
// hypertrader.info/api/bots proxy; a local dev run reads a local dashboard server.
const FEED = (
  (import.meta.env?.VITE_BOTS_FEED as string | undefined) ??
  (import.meta.env.DEV ? 'http://127.0.0.1:4173' : 'https://hypertrader.info/api/bots')
).replace(/\/$/, '');

const REFRESH_MS = 5 * 60_000; // counts, curves and daily P&L; equity moves by tick
const MAX_RETRY_MS = 30_000;

export type FeedStatus = 'connecting' | 'live' | 'offline';

interface Tick {
  type: 'tick';
  ts: number;
  bots: Record<string, { equity: number; unrealized: number; open: number }>;
}

export function useBotsFeed() {
  const [bots, setBots] = useState<Bot[]>(BOTS);
  const [asOf, setAsOf] = useState<Date>(SNAPSHOT_AS_OF);
  const [status, setStatus] = useState<FeedStatus>('connecting');
  const loaded = useRef(false);

  // figures and curves
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (isPageHidden()) return;
      try {
        const res = await fetch(`${FEED}/public/bots`);
        if (!res.ok) throw new Error(String(res.status));
        const body = (await res.json()) as { asOf: string; bots: BotSnapshot[] };
        if (cancelled || !body.bots?.length) return;
        const at = new Date(`${body.asOf}Z`);
        loaded.current = true;
        setAsOf(at);
        setBots(buildBots(body.bots, at));
      } catch {
        // keep whatever we have; the snapshot stays as the fallback
      }
    };
    load();
    const timer = setInterval(load, REFRESH_MS);
    const off = onPageVisible(load);
    return () => {
      cancelled = true;
      clearInterval(timer);
      off();
    };
  }, []);

  // live ticks
  useEffect(() => {
    let socket: WebSocket | null = null;
    let retry = 1000;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let closed = false;

    const connect = () => {
      if (closed || isPageHidden()) return;
      setStatus(s => (s === 'live' ? s : 'connecting'));
      try {
        socket = new WebSocket(`${FEED.replace(/^http/, 'ws')}/public/ws`);
      } catch {
        setStatus('offline');
        return;
      }
      socket.onmessage = ev => {
        let tick: Tick;
        try {
          tick = JSON.parse(ev.data);
        } catch {
          return;
        }
        if (tick.type !== 'tick' || !tick.bots) return;
        retry = 1000;
        setStatus('live');
        const at = tick.ts * 1000;
        setBots(prev =>
          prev.map(b => {
            const t = tick.bots[b.id];
            return t && Number.isFinite(t.equity) ? applyTick(b, t.equity, t.open, at) : b;
          }),
        );
      };
      socket.onclose = () => {
        socket = null;
        if (closed) return;
        setStatus('offline');
        if (!isPageHidden()) {
          timer = setTimeout(connect, retry);
          retry = Math.min(retry * 2, MAX_RETRY_MS);
        }
      };
      socket.onerror = () => socket?.close();
    };

    // a background tab drops its socket; showing the page again reconnects
    const onHide = () => {
      if (isPageHidden() && socket) socket.close();
    };
    document.addEventListener('visibilitychange', onHide);
    const off = onPageVisible(() => {
      if (!socket) {
        retry = 1000;
        connect();
      }
    });

    connect();
    return () => {
      closed = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onHide);
      off();
      socket?.close();
    };
  }, []);

  return { bots, asOf, status, fromFeed: loaded.current };
}
