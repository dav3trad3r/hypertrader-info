import { describe, expect, it } from 'vitest';
import snapshot from '@/data/bots-snapshot.json';
import { BOTS, RATIO_MIN_DAYS, monthlyFee, withEquity } from './botsCatalog';

describe('bots catalog', () => {
  it('has a write-up for every bot in the saved copy', () => {
    // a bot without one is left off the page without an error
    const listed = new Set(BOTS.map(b => b.id));
    expect(snapshot.bots.map(b => b.id).filter(id => !listed.has(id))).toEqual([]);
  });

  it('gives each bot its own slug, in the form the waitlist accepts', () => {
    const slugs = BOTS.map(b => b.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const slug of slugs) expect(slug).toMatch(/^[a-z0-9-]{2,40}$/);
  });

  it('shows APY and Sharpe only once a bot has enough days', () => {
    const young = BOTS.filter(b => b.daysLive < RATIO_MIN_DAYS);
    expect(young.length).toBeGreaterThan(0);
    for (const b of young) expect([b.apy, b.sharpe]).toEqual([null, null]);
    for (const b of BOTS.filter(b => b.daysLive >= RATIO_MIN_DAYS)) {
      expect(b.apy).not.toBeNull();
      expect(b.sharpe).toBe(b.liveSharpe);
    }
    // a page left open past day 7 starts showing both
    const b = young.find(y => y.liveSharpe !== null)!;
    const day8 = Date.parse(`${b.started}Z`) + 8 * 864e5;
    expect(withEquity(b, b.equity, day8).sharpe).toBe(b.liveSharpe);
    expect(withEquity(b, b.equity, day8).apy).not.toBeNull();
  });

  it('sizes the Gap Fill fee estimate on 20% of the account per trade', () => {
    const gapFill = BOTS.find(b => b.slug === 'gap-fill')!;
    // measured from its trades on 2026-12-01: about $65 a month per $10,000 at 0.01%
    const fee = monthlyFee(gapFill, 10_000);
    expect(fee).toBeGreaterThan(40);
    expect(fee).toBeLessThan(90);
  });
});
