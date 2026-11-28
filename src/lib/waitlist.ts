// The bots waitlist (workers/insights, D1 table `waitlist`). Only hypertrader.info
// itself can post; a local run pretends it worked so the form can be tried.

export const CONSENT_VERSION = 'v1';
// must match CONSENT.v1 in workers/insights/src/index.ts, which stores it with each address
export const CONSENT_TEXT = 'Email me when HyperTrader bots finish their 90-day track records. Unsubscribe any time.';

export type WaitlistResult = 'ok' | 'email' | 'slow' | 'error';

const LIVE = typeof location !== 'undefined' && /(^|\.)hypertrader\.info$/.test(location.hostname);

async function post(path: string, body: unknown): Promise<WaitlistResult> {
  if (!LIVE) {
    if (import.meta.env.DEV) console.debug('[waitlist]', path, body);
    return 'ok';
  }
  try {
    const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (res.ok) return 'ok';
    if (res.status === 429) return 'slow';
    if (res.status === 400) return 'email';
    return 'error';
  } catch {
    return 'error';
  }
}

export function joinWaitlist(input: { email: string; bots: string[]; source: 'page' | 'card'; website: string }) {
  return post('/api/waitlist', { ...input, consent: CONSENT_VERSION });
}

export function removeFromWaitlist(email: string) {
  return post('/api/waitlist/remove', { email });
}
