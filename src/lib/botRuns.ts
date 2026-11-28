// PREVIEW ONLY: pretend bot runs, kept in this browser so the page can show the
// running state and the one-bot-per-wallet rule. Nothing here reaches a server or
// trades. The real runner keeps this on the keeper and reads it back per wallet.

import { useSyncExternalStore } from 'react';

export interface PreviewRun {
  address: string;
  slug: string;
  startedAt: number;
}

const KEY = 'hypertrader:bot-runs-preview';
const listeners = new Set<() => void>();
let cache: PreviewRun[] | null = null;

function read(): PreviewRun[] {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    cache = Array.isArray(parsed) ? parsed : [];
  } catch {
    cache = [];
  }
  return cache;
}

function write(runs: PreviewRun[]) {
  cache = runs;
  try {
    localStorage.setItem(KEY, JSON.stringify(runs));
  } catch {
    // private window or blocked storage: the run lasts until reload
  }
  listeners.forEach(l => l());
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export function runForAddress(address: string): PreviewRun | undefined {
  return read().find(r => same(r.address, address));
}

export function startRun(address: string, slug: string) {
  // one bot per wallet: a wallet's earlier run is replaced, never doubled
  write([...read().filter(r => !same(r.address, address)), { address, slug, startedAt: Date.now() }]);
}

export function stopRun(address: string) {
  write(read().filter(r => !same(r.address, address)));
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function usePreviewRuns(): PreviewRun[] {
  return useSyncExternalStore(subscribe, read, () => []);
}
