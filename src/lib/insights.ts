// First-party page events, posted to /api/insights (workers/insights). No cookies and
// nothing stored in the browser: the Worker adds the country and a visitor hash that
// changes daily. Only sent from hypertrader.info itself; a local run logs to the console.

import { useEffect } from 'react';

export type InsightEvent = 'view' | 'filter' | 'day' | 'leave' | 'notify';

interface Payload {
  bot?: string;
  value?: string;
  seconds?: number;
  scroll?: number;
}

const ENDPOINT = '/api/insights';
const LIVE = typeof location !== 'undefined' && /(^|\.)hypertrader\.info$/.test(location.hostname);
// one id per page load, so a visit's events can be read together
const SESSION =
  typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2);
const sentOnce = new Set<string>();

function source() {
  const out: Record<string, string> = {};
  try {
    const ref = document.referrer ? new URL(document.referrer).hostname : '';
    if (ref && ref !== location.hostname) out.referrer = ref;
    const q = new URLSearchParams(location.search);
    for (const k of ['utm_source', 'utm_medium', 'utm_campaign']) {
      const v = q.get(k);
      if (v) out[k] = v.slice(0, 60);
    }
  } catch {
    // a malformed referrer is just no referrer
  }
  return out;
}

export function track(event: InsightEvent, data: Payload = {}) {
  const body = { event, path: location.pathname, session: SESSION, ...(event === 'view' ? source() : {}), ...data };
  if (!LIVE) {
    if (import.meta.env.DEV) console.debug('[insights]', body);
    return;
  }
  const json = JSON.stringify(body);
  try {
    if (navigator.sendBeacon?.(ENDPOINT, new Blob([json], { type: 'application/json' }))) return;
  } catch {
    // fall through to fetch
  }
  fetch(ENDPOINT, { method: 'POST', body: json, keepalive: true, headers: { 'Content-Type': 'application/json' } }).catch(() => {});
}

/** Like track, but at most once per page load for the same key. */
export function trackOnce(key: string, event: InsightEvent, data: Payload = {}) {
  if (sentOnce.has(key)) return;
  sentOnce.add(key);
  track(event, data);
}

/** A view on arrival, then on leaving: how long the page was visible and how far down they read. */
export function usePageInsights() {
  useEffect(() => {
    track('view');
    let visibleMs = 0;
    let since = document.visibilityState === 'visible' ? Date.now() : 0;
    let deepest = 0;
    let sent = false;

    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      if (max > 0) deepest = Math.max(deepest, Math.round((window.scrollY / max) * 100));
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        if (since) visibleMs += Date.now() - since;
        since = 0;
      } else {
        since = Date.now();
      }
    };
    const leave = () => {
      if (sent) return;
      sent = true;
      if (since) visibleMs += Date.now() - since;
      track('leave', { seconds: Math.min(86_400, Math.round(visibleMs / 1000)), scroll: Math.min(100, deepest) });
    };

    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', leave);
      leave(); // navigating to another page of the site
    };
  }, []);
}
