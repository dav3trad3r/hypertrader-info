import { useMemo, useState } from 'react';
import { FlaskConical, LineChart, Wallet } from 'lucide-react';
import { Header } from '@/components/Header';
import { OpenSourceLinks } from '@/components/OpenSourceLinks';
import { BotMark, FamilyTag, ProtocolTag, Sparkline, TrackRecord } from '@/components/bots/BotParts';
import { APY_MIN_DAYS, BOTS, FAMILIES, SNAPSHOT_AS_OF, TRACK_RECORD_TARGET_DAYS, fmtPct, type Bot, type BotFamily } from '@/lib/botsCatalog';
import { cn } from '@/lib/utils';

const FAMILY_ORDER: BotFamily[] = ['gap', 'trend', 'basket', 'grid', 'ai'];

const PLAN = [
  {
    icon: FlaskConical,
    title: `${TRACK_RECORD_TARGET_DAYS} days on paper`,
    body: 'Every bot trades a test account with no real money, under the same rules it would follow for you.',
  },
  {
    icon: LineChart,
    title: 'A track record you can watch',
    body: 'Return, APY, Sharpe, trades and win rate for each bot from its first day, so you can judge it before it touches your money.',
  },
  {
    icon: Wallet,
    title: 'Then on your wallet',
    body: `Bots that finish the ${TRACK_RECORD_TARGET_DAYS} days in profit open up to run on your own Hyperliquid wallet. Your funds stay in it.`,
  },
];

function Stat({ label, value, tone, hint }: { label: string; value: string; tone?: 'up' | 'down'; hint?: string }) {
  return (
    <div title={hint} className={cn(hint && 'cursor-help')}>
      <dt className="text-[11px] text-muted-foreground">{label}</dt>
      <dd className={cn('font-mono font-semibold', tone === 'up' ? 'text-profit' : tone === 'down' ? 'text-loss' : 'text-foreground')}>{value}</dd>
    </div>
  );
}

function BotCard({ bot }: { bot: Bot }) {
  const up = bot.pnl >= 0;
  return (
    <article className="flex flex-col gap-3 bg-card border border-border rounded-lg p-4">
      <div className="flex items-start gap-3">
        <BotMark bot={bot} />
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold text-foreground truncate">{bot.title}</h3>
          <FamilyTag family={bot.family} className="mt-1" />
        </div>
        <ProtocolTag protocol={bot.protocol} />
      </div>
      <p className="text-sm text-muted-foreground line-clamp-2 min-h-[2.5rem]">{bot.tagline}</p>
      <Sparkline points={bot.series} up={up} />
      <dl className="grid grid-cols-3 gap-x-2 gap-y-3 text-center">
        <Stat label="Return" value={fmtPct(bot.returnPct)} tone={up ? 'up' : 'down'} />
        <Stat
          label="APY"
          value={bot.apy === null ? '–' : `${bot.apy >= 0 ? '+' : ''}${Math.round(bot.apy).toLocaleString()}%`}
          tone={bot.apy === null ? undefined : bot.apy >= 0 ? 'up' : 'down'}
          hint={
            bot.apy === null
              ? `Shown from day ${APY_MIN_DAYS}`
              : `Return so far x 365 / ${bot.daysLive.toFixed(1)} days. Not a forecast.`
          }
        />
        <Stat
          label="Sharpe"
          value={bot.liveSharpe === null ? '–' : bot.liveSharpe.toFixed(1)}
          hint={
            bot.liveSharpe === null
              ? 'Not reported for this bot yet'
              : `Live, over ${bot.sharpeDays} days${bot.btSharpe === null ? '' : `. Backtest: ${bot.btSharpe.toFixed(1)}`}`
          }
        />
        <Stat label="Trades" value={String(bot.trades)} />
        <Stat label="Win rate" value={bot.winRate === null ? '–' : `${Math.round(bot.winRate)}%`} />
        <Stat label="Worst drop" value={bot.mdd > 0 ? `-${bot.mdd.toFixed(1)}%` : '0%'} />
      </dl>
      <TrackRecord days={bot.daysLive} endsAt={bot.trackRecordEnds} />
    </article>
  );
}

const Bots = () => {
  const [family, setFamily] = useState<BotFamily | 'all'>('all');

  const shown = useMemo(
    () =>
      BOTS.filter(b => family === 'all' || b.family === family).sort(
        (a, b) => FAMILY_ORDER.indexOf(a.family) - FAMILY_ORDER.indexOf(b.family) || b.returnPct - a.returnPct,
      ),
    [family],
  );

  const counts = useMemo(() => {
    const c: Partial<Record<BotFamily, number>> = {};
    for (const b of BOTS) c[b.family] = (c[b.family] ?? 0) + 1;
    return c;
  }, []);

  const asOf = SNAPSHOT_AS_OF.toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' });

  return (
    <div className="min-h-screen bg-background grid-bg">
      <Header />

      <main className="container mx-auto px-4 py-8 space-y-8">
        <section className="max-w-3xl space-y-3">
          <h2 className="text-2xl sm:text-3xl font-bold text-foreground">Trading bots</h2>
          <p className="text-muted-foreground">
            Each bot is building a {TRACK_RECORD_TARGET_DAYS}-day track record on paper. Watch how they do. The ones that finish in profit will be
            available to run on your own Hyperliquid wallet.
          </p>
        </section>

        <section aria-label="The plan" className="grid gap-3 sm:grid-cols-3">
          {PLAN.map((h, i) => (
            <div key={h.title} className="bg-card border border-border rounded-lg p-4">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-md bg-primary/10 text-primary">
                  <h.icon className="w-4 h-4" />
                </span>
                <span className="text-xs font-mono text-muted-foreground">{i + 1}</span>
              </div>
              <h3 className="mt-3 font-medium text-foreground">{h.title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{h.body}</p>
            </div>
          ))}
        </section>

        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2" role="tablist" aria-label="Bot type">
              {(['all', ...FAMILY_ORDER] as const).map(f => (
                <button
                  key={f}
                  role="tab"
                  aria-selected={family === f}
                  onClick={() => setFamily(f)}
                  className={cn(
                    'rounded-full border px-3 py-1 text-sm transition-colors',
                    family === f ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:text-foreground',
                  )}
                >
                  {f === 'all' ? 'All' : FAMILIES[f].label}
                  <span className="ml-1.5 font-mono text-xs opacity-70">{f === 'all' ? BOTS.length : counts[f]}</span>
                </button>
              ))}
            </div>
            <span className="text-xs text-muted-foreground">Updated {asOf}</span>
          </div>
          {family !== 'all' && <p className="text-sm text-muted-foreground">{FAMILIES[family].blurb}</p>}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map(b => (
              <BotCard key={b.slug} bot={b} />
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-border mt-12 py-6">
        <div className="container mx-auto px-4 text-center">
          <p className="text-xs text-muted-foreground">
            <span className="font-medium text-foreground">HyperTrader</span> • Paper results, not a forecast • Not financial advice<OpenSourceLinks />
          </p>
        </div>
      </footer>
    </div>
  );
};

export default Bots;
