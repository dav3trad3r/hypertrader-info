// The bots a visitor could run on their own Hyperliquid wallet (PREVIEW).
//
// Numbers come from a snapshot of the Nagano paper accounts (src/data/
// bots-snapshot.json, taken 2026-11-28 from the bot dashboard, whose API needs a
// login so the browser cannot read it live yet). Every figure is a paper result.
//
// Plan behind the page (see memory project-hypertrader-bots): non-custodial, one
// bot per wallet, the user signs a named trading key and a builder fee with their
// main wallet, and stopping a bot closes its positions.

import snapshot from '@/data/bots-snapshot.json';

export type BotFamily = 'gap' | 'trend' | 'basket' | 'grid' | 'ai';

export interface BotSnapshot {
  id: string;
  name: string;
  kind: string;
  started: string;
  markets: number;
  sample: string[];
  basket: string | null;
  equity: number;
  pnl: number;
  trades: number;
  closed: number;
  wins: number;
  pf: number | null;
  fees: number;
  excluded: number;
  liveSharpe: number | null;
  sharpeDays: number;
  btSharpe: number | null;
  mdd: number;
  open: number;
  /** [hours since the first point, equity] */
  eq: [number, number][];
  /** Hours where the dashboard's saved equity readings begin. Points before it are the
   *  balance after each closed trade (the dashboard API returns only the start point and
   *  its latest 1,000 readings, so longer-running bots have a hole there). */
  tradesUntil?: number;
}

export type BotProtocol = 'hyperliquid' | 'bskts';

export interface Bot extends BotSnapshot {
  slug: string;
  /** Where its trades live: bskts for the basket bots, Hyperliquid for the rest */
  protocol: BotProtocol;
  /** When the 90-day paper track record completes */
  trackRecordEnds: Date;
  title: string;
  tagline: string;
  family: BotFamily;
  /** Plain-language rules, one line each */
  rules: string[];
  /** Coins the bot can trade, as Hyperliquid names them ("xyz:GOLD", "BTC"), or null for "every xyz market" */
  coins: string[] | null;
  startBalance: number;
  returnPct: number;
  daysLive: number;
  winRate: number | null;
  /** Simple annualised return in % (return x 365 / days live), null before APY_MIN_DAYS */
  apy: number | null;
  /** Rough daily notional traded as a multiple of the account (for fee estimates) */
  turnoverPerDay: number;
  /** points for charts: [ms timestamp, equity] */
  series: [number, number][];
  /** ms timestamp where saved equity readings begin; earlier points are closed-trade balances */
  tradesUntilMs: number | null;
}

export const SNAPSHOT_AS_OF = new Date(`${snapshot.asOf}Z`);
/** Days of paper results we want before a bot is offered for real money. */
export const TRACK_RECORD_TARGET_DAYS = 90;
/** APY needs at least this many days of results; before that a yearly figure is mostly noise. */
export const APY_MIN_DAYS = 7;
/** The builder fee the bots would charge, in basis points (1 bp = 0.01%). */
export const BUILDER_FEE_BPS = 1;

export const FAMILIES: Record<BotFamily, { label: string; blurb: string }> = {
  gap: {
    label: 'Gap fill',
    blurb: 'Waits for price to come back into a recent one-hour gap, then trades in the direction of the daily trend.',
  },
  trend: {
    label: 'Trend',
    blurb: 'Follows the 50 and 200 moving averages on 4-hour candles for BTC, ETH and SOL.',
  },
  basket: {
    label: 'Basket',
    blurb: 'Trades a bskts basket as one market, with gap entries and a trailing stop.',
  },
  grid: {
    label: 'Grid',
    blurb: 'Keeps buy orders below price and sell orders above it, and earns from back-and-forth moves.',
  },
  ai: {
    label: 'AI',
    blurb: 'Claude makes or filters the trading decisions.',
  },
};

const GAP_RULES = (minGap: string, extra: string[] = []) => [
  `Enters on the first return into a one-hour gap of at least ${minGap} the market's average range (ATR), in the daily trend`,
  'Stop goes just beyond the gap, never more than 5% away',
  ...extra,
  'Uses the whole account per trade (1x, no leverage), up to five trades at once',
  'Scans every liquid stock, index and commodity market on Hyperliquid',
];

const BASKET_RULES = (basket: string, members: string) => [
  `Treats the ${basket} basket (${members}) as one market`,
  'Enters on the first return into a one-hour gap of at least 1 ATR, in the daily trend',
  'Stop goes just beyond the gap, never more than 5% away; trails at 2 ATR once up one risk unit',
  'Uses the whole account per trade (1x, no leverage)',
];

const GRID_RULES = (market: string, step: string, levels: string, order: string) => [
  `Places ${levels} buy orders below and ${levels} sell orders above the ${market} price, ${step} apart`,
  `Each order is ${order}; no leverage beyond 1x of the account`,
  'Moves the ladder when price runs three steps past either end',
];

interface Meta {
  slug: string;
  title: string;
  tagline: string;
  family: BotFamily;
  rules: string[];
  coins: string[] | null;
  /** notional of one trade as a share of the account */
  perTrade: number;
}

const META: Record<string, Meta> = {
  'nagano-fvg-paper': { slug: 'gap-fill', title: 'Gap Fill', tagline: 'One-hour gaps of 1 ATR or more, across every stock and commodity market', family: 'gap', rules: GAP_RULES('1x', ['Skips new entries over the weekend']), coins: null, perTrade: 1 },
  'nagano-fvg-watchdog': { slug: 'gap-fill-watchdog', title: 'Gap Fill + AI Watchdog', tagline: 'Gap Fill, with Claude able to veto entries that look wrong', family: 'gap', rules: GAP_RULES('1x', ['Claude reviews each entry and can block it', 'Skips new entries over the weekend']), coins: null, perTrade: 1 },
  'nagano-fvg-asdeployed': { slug: 'gap-fill-fast', title: 'Gap Fill Fast', tagline: 'Takes smaller gaps (0.25 ATR), so it trades far more often', family: 'gap', rules: GAP_RULES('0.25x'), coins: null, perTrade: 1 },
  'nagano-fvg-trail': { slug: 'gap-fill-trailing', title: 'Gap Fill Trailing', tagline: 'Gap Fill with a 2 ATR trailing stop to hold winners longer', family: 'gap', rules: GAP_RULES('1x', ['Trails the stop 2 ATR behind price once a trade is in profit', 'Skips new entries over the weekend']), coins: null, perTrade: 1 },
  'nagano-trend-paper': { slug: 'crypto-trend', title: 'Crypto Trend', tagline: 'Always long or short BTC, ETH and SOL with the 50/200 trend', family: 'trend', rules: ['Long when the 50 moving average is above the 200 on 4-hour candles, short when below', 'Always in the market on BTC, ETH and SOL', '1x of the account, split across the three'], coins: ['BTC', 'ETH', 'SOL'], perTrade: 1 },
  'nagano-trend-trail': { slug: 'crypto-trend-trailing', title: 'Crypto Trend Trailing', tagline: 'Crypto Trend with a 6 ATR trailing stop', family: 'trend', rules: ['Long when the 50 moving average is above the 200 on 4-hour candles, short when below', 'Trails a stop 6 ATR behind price; after a stop it waits for the averages to cross again', '1x of the account, split across BTC, ETH and SOL'], coins: ['BTC', 'ETH', 'SOL'], perTrade: 1 },
  'nagano-basket-fable': { slug: 'fable-basket', title: 'FABLE Basket', tagline: 'Chipmakers MU, AMD, TSM, INTC and SNDK traded as one', family: 'basket', rules: BASKET_RULES('FABLE', 'MU, AMD, TSM, INTC, SNDK'), coins: ['xyz:MU', 'xyz:AMD', 'xyz:TSM', 'xyz:INTC', 'xyz:SNDK'], perTrade: 1 },
  'nagano-basket-buildout': { slug: 'buildout-basket', title: 'BUILDOUT Basket', tagline: 'AI infrastructure names traded as one', family: 'basket', rules: BASKET_RULES('BUILDOUT', 'AVGO, CBRS, CRWV, NBIS, ORCL'), coins: ['xyz:AVGO', 'xyz:CBRS', 'xyz:CRWV', 'xyz:NBIS', 'xyz:ORCL'], perTrade: 1 },
  'nagano-basket-metals': { slug: 'metals-basket', title: 'METALS Basket', tagline: 'Gold, copper and silver traded as one', family: 'basket', rules: BASKET_RULES('METALS', 'GOLD, COPPER, SILVER'), coins: ['xyz:GOLD', 'xyz:COPPER', 'xyz:SILVER'], perTrade: 1 },
  'nagano-basket-memory': { slug: 'memory-basket', title: 'MEMORY Basket', tagline: 'Memory chipmakers CXMT, SK Hynix and Samsung traded as one', family: 'basket', rules: BASKET_RULES('MEMORY', 'CXMT, SKHX, SMSN'), coins: ['xyz:CXMT', 'xyz:SKHX', 'xyz:SMSN'], perTrade: 1 },
  'nagano-grid-amzn': { slug: 'amzn-grid', title: 'AMZN Grid', tagline: 'Neutral ladder on Amazon, 0.4% steps', family: 'grid', rules: GRID_RULES('AMZN', '0.4%', '50', '$500'), coins: ['xyz:AMZN'], perTrade: 500 / 25000 },
  'nagano-grid-tsla': { slug: 'tsla-grid', title: 'TSLA Grid', tagline: 'Neutral ladder on Tesla, 0.5% steps', family: 'grid', rules: GRID_RULES('TSLA', '0.5%', '50', '$500'), coins: ['xyz:TSLA'], perTrade: 500 / 25000 },
  'nagano-grid-cl': { slug: 'crude-grid', title: 'Crude Grid', tagline: 'Neutral ladder on crude oil, 0.5% steps', family: 'grid', rules: GRID_RULES('crude oil', '0.5%', '50', '$500'), coins: ['xyz:CL'], perTrade: 500 / 25000 },
  'nagano-grid-copper': { slug: 'copper-lean-grid', title: 'Copper Lean Grid', tagline: 'Leans long above the 140-day average, short below', family: 'grid', rules: ['Leans long while copper is above its 140-day moving average, short while below (2% band)', 'Eight orders, 0.8% apart, 1x of the account', 'Moves the ladder when price runs three steps past either end'], coins: ['xyz:COPPER'], perTrade: 1 / 8 },
  'nagano-claude-paper': { slug: 'claude-trader', title: 'Claude Trader', tagline: 'Claude reads the markets and decides every trade', family: 'ai', rules: ['Claude reviews the markets each cycle and decides entries, exits and size', 'Bound by the same 5% stop cap and 1x limit as the rule bots'], coins: null, perTrade: 1 },
  'nagano-claude-signals': { slug: 'claude-gap-filter', title: 'Claude Gap Filter', tagline: 'Gap Fill signals, taken only when Claude agrees', family: 'ai', rules: ['Starts from Gap Fill Trailing signals', 'Claude accepts or rejects each one before it is traded', 'Same stops and sizing as Gap Fill Trailing'], coins: null, perTrade: 1 },
};

const DAY = 864e5;

function build(s: BotSnapshot): Bot {
  const m = META[s.id];
  const startBalance = Math.round(s.equity - s.pnl);
  const startedMs = Date.parse(`${s.started}Z`);
  const daysLive = Math.max(0.5, (SNAPSHOT_AS_OF.getTime() - startedMs) / DAY);
  // each closed trade opened and closed one notional; an open one has only opened
  const notional = (s.closed * 2 + (s.trades - s.closed)) * m.perTrade * startBalance;
  const lastPoint = s.eq[s.eq.length - 1]?.[0] ?? 0;
  const firstMs = SNAPSHOT_AS_OF.getTime() - lastPoint * 36e5;
  return {
    ...s,
    slug: m.slug,
    protocol: s.basket ? 'bskts' : 'hyperliquid',
    trackRecordEnds: new Date(startedMs + TRACK_RECORD_TARGET_DAYS * DAY),
    title: m.title,
    tagline: m.tagline,
    family: m.family,
    rules: m.rules,
    coins: m.coins,
    startBalance,
    returnPct: (s.pnl / startBalance) * 100,
    daysLive,
    winRate: s.closed > 0 ? (s.wins / s.closed) * 100 : null,
    apy: daysLive >= APY_MIN_DAYS ? ((s.pnl / startBalance) * 100 * 365) / daysLive : null,
    turnoverPerDay: notional / startBalance / daysLive,
    series: s.eq.map(([h, e]) => [firstMs + h * 36e5, e]),
    tradesUntilMs: s.tradesUntil ? firstMs + s.tradesUntil * 36e5 : null,
  };
}

export const BOTS: Bot[] = (snapshot.bots as BotSnapshot[]).map(build);

export function botBySlug(slug: string | undefined): Bot | undefined {
  return BOTS.find(b => b.slug === slug);
}

/** Estimated builder fee a user would pay per month running this bot with `balance`. */
export function monthlyFee(bot: Bot, balance: number, bps = BUILDER_FEE_BPS): number {
  return bot.turnoverPerDay * balance * (bps / 10_000) * 30;
}

export function fmtPct(v: number, digits = 1): string {
  return `${v >= 0 ? '+' : ''}${v.toFixed(digits)}%`;
}
