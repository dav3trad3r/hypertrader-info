// The Nagano paper bots, building a 90-day track record on /bots.
//
// Live figures come from the bot dashboard's public feed (src/hooks/useBotsFeed.ts):
// GET /public/bots for the figures and curves, a WebSocket /public/ws for ticks. The
// snapshot in src/data/bots-snapshot.json (28 Nov) is the fallback when the feed is
// down. Every figure is a paper result.
//
// Plan behind the page (see memory project-hypertrader-bots): bots that finish 90 days
// in profit open up to run on a visitor's own wallet, non-custodial, one bot per wallet.

import snapshot from '@/data/bots-snapshot.json';

export type BotFamily = 'gap' | 'breakout' | 'trend' | 'basket' | 'grid' | 'ai';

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
  /** What the backtest covered, from the bot dashboard */
  btNote?: string | null;
  mdd: number;
  open: number;
  /** [hours since the first point, equity] */
  eq: [number, number][];
  /** Hours where the dashboard's saved equity readings begin. Points before it are the
   *  balance after each closed trade (the dashboard API returns only the start point and
   *  its latest 1,000 readings, so longer-running bots have a hole there). */
  tradesUntil?: number;
  /** [UTC date, P&L that day] from the feed; derived from `eq` when missing */
  daily?: [string, number][];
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
  /** Simple annualised return in % (return x 365 / days live), null before RATIO_MIN_DAYS */
  apy: number | null;
  /** liveSharpe once there are RATIO_MIN_DAYS of results, null before */
  sharpe: number | null;
  /** Rough daily notional traded as a multiple of the account (for fee estimates) */
  turnoverPerDay: number;
  /** points for charts: [ms timestamp, equity] */
  series: [number, number][];
  /** ms timestamp where saved equity readings begin; earlier points are closed-trade balances */
  tradesUntilMs: number | null;
  /** P&L per UTC day since the start, oldest first */
  days: { date: string; pnl: number }[];
}

export const SNAPSHOT_AS_OF = new Date(`${snapshot.asOf}Z`);
/** Days of paper results we want before a bot is offered for real money. */
export const TRACK_RECORD_TARGET_DAYS = 90;
/** APY and Sharpe need at least this many days of results. Before that they are mostly noise:
 *  one flat day plus one active day always gives a Sharpe of +13.5 or -13.5, whatever the P&L. */
export const RATIO_MIN_DAYS = 7;
/** The builder fee the bots would charge, in basis points (1 bp = 0.01%). */
export const BUILDER_FEE_BPS = 1;

export const FAMILIES: Record<BotFamily, { label: string; blurb: string }> = {
  gap: {
    label: 'Gap fill',
    blurb: 'Waits for price to come back into a recent one-hour gap, then trades it: with the daily trend, or once a 15-minute candle confirms the move.',
  },
  breakout: {
    label: 'Breakout',
    blurb: 'Trades the first break out of the US market’s opening half hour, and closes everything before the market does.',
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
    blurb: 'Claude makes the trading decisions, or manages trades the rule bots open.',
  },
};

const GAP_RULES = (minGap: string, extra: string[] = []) => [
  `Enters on the first return into a one-hour gap of at least ${minGap} the market's average range (ATR), in the daily trend`,
  'Stop goes just beyond the gap, never more than 5% away',
  ...extra,
  'Uses 20% of the account per trade, up to five trades at once (1x in total)',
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
  'nagano-fvg-paper': { slug: 'gap-fill', title: 'Gap Fill', tagline: 'One-hour gaps of 1 ATR or more, across every stock and commodity market', family: 'gap', rules: GAP_RULES('1x', ['Skips new entries over the weekend']), coins: null, perTrade: 0.2 },
  'nagano-fvg-watchdog': { slug: 'gap-fill-watchdog', title: 'Gap Fill + AI Watchdog', tagline: 'Gap Fill, with Claude watching open trades: it can close them early or tighten stops', family: 'gap', rules: GAP_RULES('1x', ['Claude reviews open trades and can close them or tighten stops; it never opens trades or widens stops', 'After a loss, Claude can block similar entries for up to 30 days', 'Skips new entries over the weekend']), coins: null, perTrade: 0.2 },
  'nagano-fvg-asdeployed': { slug: 'gap-fill-fast', title: 'Gap Fill Fast', tagline: 'Takes smaller gaps (0.25 ATR), so it trades far more often', family: 'gap', rules: GAP_RULES('0.25x'), coins: null, perTrade: 0.2 },
  'nagano-fvg-trail': { slug: 'gap-fill-trailing', title: 'Gap Fill Trailing', tagline: 'Gap Fill with a 2 ATR trailing stop to hold winners longer', family: 'gap', rules: GAP_RULES('1x', ['Trails the stop 2 ATR behind price once a trade is in profit', 'Skips new entries over the weekend']), coins: null, perTrade: 0.2 },
  'nagano-fvg-mtf': { slug: 'gap-fill-confirmed', title: 'Gap Fill Confirmed', tagline: 'Enters a one-hour gap only after a 15-minute break confirms it. Up to 5x exposure', family: 'gap', rules: ['Watches for price to return into a one-hour gap of at least 0.5x the market’s average range (ATR)', 'Enters on the first 15-minute close beyond the last swing high or low, within four hours', 'Stop just beyond the gap, target at three times the risk', 'Risks 0.5% of the account per trade, at most 20% of it in one market and 5x across all of them'], coins: null, perTrade: 0.2 },
  'nagano-orb-paper': { slug: 'opening-breakout', title: 'Opening Breakout', tagline: 'Trades the first break out of the US market’s opening half hour. Up to 5x exposure', family: 'breakout', rules: ['Marks the high and low of the first 30 minutes after the US market opens (9:30 to 10:00 New York)', 'Enters on the first 5-minute close beyond that range, up to 12:00 New York, once a day per market', 'Stop on the other side of the range, target at twice the risk; closes whatever is left 5 minutes before the market does', 'Risks 0.5% of the account per trade, at most 20% of it in one market and 5x across all of them'], coins: null, perTrade: 0.2 },
  'nagano-orb-watchdog': { slug: 'opening-breakout-watchdog', title: 'Breakout + AI Watchdog', tagline: 'Opening Breakout, with Claude able to close trades early or tighten stops. Up to 5x exposure', family: 'breakout', rules: ['Marks the high and low of the first 30 minutes after the US market opens (9:30 to 10:00 New York)', 'Enters on the first 5-minute close beyond that range, up to 12:00 New York, once a day per market', 'Stop on the other side of the range, target at twice the risk; closes whatever is left 5 minutes before the market does', 'Risks 0.5% of the account per trade, at most 20% of it in one market and 5x across all of them', 'Claude reviews open trades and can close them or tighten stops; it never opens trades or widens stops', 'After a loss, Claude can block similar entries for up to 30 days'], coins: null, perTrade: 0.2 },
  'nagano-trend-paper': { slug: 'crypto-trend', title: 'Crypto Trend', tagline: 'Always long or short BTC, ETH and SOL with the 50/200 trend', family: 'trend', rules: ['Long when the 50 moving average is above the 200 on 4-hour candles, short when below', 'Always in the market on BTC, ETH and SOL', '1x of the account, split across the three'], coins: ['BTC', 'ETH', 'SOL'], perTrade: 1 / 3 },
  'nagano-trend-trail': { slug: 'crypto-trend-trailing', title: 'Crypto Trend Trailing', tagline: 'Crypto Trend with a 6 ATR trailing stop', family: 'trend', rules: ['Long when the 50 moving average is above the 200 on 4-hour candles, short when below', 'Trails a stop 6 ATR behind price; after a stop it waits for the averages to cross again', '1x of the account, split across BTC, ETH and SOL'], coins: ['BTC', 'ETH', 'SOL'], perTrade: 1 / 3 },
  'nagano-basket-fable': { slug: 'fable-basket', title: 'FABLE Basket', tagline: 'Chipmakers MU, AMD, TSM, INTC and SNDK traded as one', family: 'basket', rules: BASKET_RULES('FABLE', 'MU, AMD, TSM, INTC, SNDK'), coins: ['xyz:MU', 'xyz:AMD', 'xyz:TSM', 'xyz:INTC', 'xyz:SNDK'], perTrade: 1 },
  'nagano-basket-buildout': { slug: 'buildout-basket', title: 'BUILDOUT Basket', tagline: 'AI infrastructure names traded as one', family: 'basket', rules: BASKET_RULES('BUILDOUT', 'AVGO, CBRS, CRWV, NBIS, ORCL'), coins: ['xyz:AVGO', 'xyz:CBRS', 'xyz:CRWV', 'xyz:NBIS', 'xyz:ORCL'], perTrade: 1 },
  'nagano-basket-metals': { slug: 'metals-basket', title: 'METALS Basket', tagline: 'Gold, copper and silver traded as one', family: 'basket', rules: BASKET_RULES('METALS', 'GOLD, COPPER, SILVER'), coins: ['xyz:GOLD', 'xyz:COPPER', 'xyz:SILVER'], perTrade: 1 },
  'nagano-basket-memory': { slug: 'memory-basket', title: 'MEMORY Basket', tagline: 'Memory chipmakers CXMT, SK Hynix and Samsung traded as one', family: 'basket', rules: BASKET_RULES('MEMORY', 'CXMT, SKHX, SMSN'), coins: ['xyz:CXMT', 'xyz:SKHX', 'xyz:SMSN'], perTrade: 1 },
  'nagano-grid-amzn': { slug: 'amzn-grid', title: 'AMZN Grid', tagline: 'Neutral ladder on Amazon, 0.4% steps', family: 'grid', rules: GRID_RULES('AMZN', '0.4%', '50', '$500'), coins: ['xyz:AMZN'], perTrade: 500 / 25000 },
  'nagano-grid-tsla': { slug: 'tsla-grid', title: 'TSLA Grid', tagline: 'Neutral ladder on Tesla, 0.5% steps', family: 'grid', rules: GRID_RULES('TSLA', '0.5%', '50', '$500'), coins: ['xyz:TSLA'], perTrade: 500 / 25000 },
  'nagano-grid-cl': { slug: 'crude-grid', title: 'Crude Grid', tagline: 'Neutral ladder on crude oil, 0.5% steps', family: 'grid', rules: GRID_RULES('crude oil', '0.5%', '50', '$500'), coins: ['xyz:CL'], perTrade: 500 / 25000 },
  'nagano-grid-copper': { slug: 'copper-lean-grid', title: 'Copper Lean Grid', tagline: 'Leans long above the 140-day average, short below', family: 'grid', rules: ['Leans long while copper is above its 140-day moving average, short while below (2% band)', 'Eight orders, 0.8% apart, 1x of the account', 'Moves the ladder when price runs three steps past either end'], coins: ['xyz:COPPER'], perTrade: 1 / 8 },
  'nagano-claude-paper': { slug: 'claude-trader', title: 'Claude Trader', tagline: 'Claude reads the markets and decides every trade. Up to 5x exposure', family: 'ai', rules: ['Claude reviews the markets each cycle and decides entries, exits and size', 'Risks about 0.5% of the account per trade, up to 5x the account across all trades'], coins: null, perTrade: 0.37 },
  'nagano-claude-signals': { slug: 'claude-gap-manager', title: 'Claude Gap Manager', tagline: 'Takes every Gap Fill signal (since 27 Nov) and Claude manages the trade. Up to 5x exposure', family: 'ai', rules: ['Takes every Gap Fill and Gap Fill Trailing entry it is allowed to; until 27 Nov Claude could skip them', 'Claude manages each trade once it is open', 'Risks about 0.5% of the account per trade, up to 5x the account across all trades'], coins: null, perTrade: 0.27 },
};

const DAY = 864e5;
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** End-of-day value minus the day before, for each UTC day from the start to `until`. */
function dailyFromSeries(series: [number, number][], startBalance: number, until: number) {
  const out: { date: string; pnl: number }[] = [];
  if (!series.length) return out;
  let prev = startBalance, value = series[0][1], i = 0;
  for (let d = Math.floor(series[0][0] / DAY); d <= Math.floor(until / DAY); d++) {
    const end = (d + 1) * DAY;
    while (i < series.length && series[i][0] < end) value = series[i++][1];
    out.push({ date: isoDay(d * DAY), pnl: value - prev });
    prev = value;
  }
  return out;
}

function build(s: BotSnapshot, asOf: Date): Bot | null {
  const m = META[s.id];
  if (!m) return null; // a bot the page has no write-up for yet
  const startBalance = Math.round(s.equity - s.pnl);
  const startedMs = Date.parse(`${s.started}Z`);
  const daysLive = Math.max(0.5, (asOf.getTime() - startedMs) / DAY);
  // each closed trade opened and closed one notional; an open one has only opened
  const notional = (s.closed * 2 + (s.trades - s.closed)) * m.perTrade * startBalance;
  const series: [number, number][] = s.eq.map(([h, e]) => [startedMs + h * 36e5, e]);
  const bot: Bot = {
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
    returnPct: 0,
    daysLive,
    winRate: s.closed > 0 ? (s.wins / s.closed) * 100 : null,
    apy: null,
    sharpe: null,
    turnoverPerDay: notional / startBalance / daysLive,
    series,
    tradesUntilMs: s.tradesUntil ? startedMs + s.tradesUntil * 36e5 : null,
    days: s.daily
      ? s.daily.map(([date, pnl]) => ({ date, pnl }))
      : dailyFromSeries(series, startBalance, asOf.getTime()),
  };
  return withEquity(bot, s.equity, asOf.getTime());
}

/** Restate the figures that move with equity and time (P&L, return, APY, whether Sharpe shows). */
export function withEquity(bot: Bot, equity: number, at: number): Bot {
  const pnl = equity - bot.startBalance;
  const returnPct = (pnl / bot.startBalance) * 100;
  const daysLive = Math.max(bot.daysLive, (at - Date.parse(`${bot.started}Z`)) / DAY);
  const enough = daysLive >= RATIO_MIN_DAYS;
  return {
    ...bot,
    equity,
    pnl,
    returnPct,
    daysLive,
    apy: enough ? (returnPct * 365) / daysLive : null,
    sharpe: enough ? bot.liveSharpe : null,
  };
}

/** A live tick: new equity, open count, a moving last point on the curve and today's P&L. */
export function applyTick(bot: Bot, equity: number, open: number, at: number): Bot {
  const next = withEquity(bot, equity, at);
  const last = bot.series[bot.series.length - 1];
  // the live point moves with each tick and is kept for good every 5 minutes
  const series: [number, number][] =
    (bot as LiveBot).liveTail && last && at - last[0] < 5 * 60_000
      ? [...bot.series.slice(0, -1), [at, equity]]
      : [...bot.series, [at, equity]];
  const today = isoDay(at);
  const days = [...bot.days];
  const before = days.filter(d => d.date < today).reduce((sum, d) => sum + d.pnl, bot.startBalance);
  if (days.length && days[days.length - 1].date === today) days[days.length - 1] = { date: today, pnl: equity - before };
  else days.push({ date: today, pnl: equity - before });
  return { ...next, open, series, days, liveTail: true } as LiveBot;
}

type LiveBot = Bot & { liveTail?: boolean };

export function buildBots(raw: BotSnapshot[], asOf: Date): Bot[] {
  return raw.map(s => build(s, asOf)).filter((b): b is Bot => b !== null);
}

export const BOTS: Bot[] = buildBots(snapshot.bots as BotSnapshot[], SNAPSHOT_AS_OF);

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
