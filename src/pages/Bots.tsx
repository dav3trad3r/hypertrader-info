import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { MousePointerClick, KeyRound, Square, Wallet, FlaskConical } from 'lucide-react';
import { Header } from '@/components/Header';
import { OpenSourceLinks } from '@/components/OpenSourceLinks';
import { BotMark, FamilyTag, Sparkline, TrackRecord } from '@/components/bots/BotParts';
import { BOTS, FAMILIES, SNAPSHOT_AS_OF, fmtPct, type Bot, type BotFamily } from '@/lib/botsCatalog';
import { usePreviewRuns } from '@/lib/botRuns';
import { cn } from '@/lib/utils';

const FAMILY_ORDER: BotFamily[] = ['gap', 'trend', 'basket', 'grid', 'ai'];

const HOW = [
  { icon: MousePointerClick, title: 'Pick a bot', body: 'Each one follows fixed rules you can read in full before you start.' },
  { icon: KeyRound, title: 'Approve a trading key', body: 'It can place orders on your Hyperliquid account. It cannot withdraw.' },
  { icon: Wallet, title: 'One bot per wallet', body: 'Your funds stay in your wallet. Use another wallet to run a second bot.' },
  { icon: Square, title: 'Stop any time', body: 'Stopping closes the bot’s positions and cancels its orders.' },
];

function BotCard({ bot, running }: { bot: Bot; running: boolean }) {
  const up = bot.pnl >= 0;
  return (
    <Link
      to={`/bots/${bot.slug}`}
      className="group flex flex-col gap-3 bg-card border border-border rounded-lg p-4 transition-colors hover:border-primary/50"
    >
      <div className="flex items-start gap-3">
        <BotMark bot={bot} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="font-semibold text-foreground truncate group-hover:text-primary transition-colors">{bot.title}</h3>
            {running && <span className="h-2 w-2 shrink-0 rounded-full bg-profit" title="Running in this browser (preview)" />}
          </div>
          <FamilyTag family={bot.family} className="mt-1" />
        </div>
      </div>
      <p className="text-sm text-muted-foreground line-clamp-2 min-h-[2.5rem]">{bot.tagline}</p>
      <Sparkline points={bot.series} up={up} />
      <dl className="grid grid-cols-3 gap-2 text-center">
        <div>
          <dt className="text-[11px] text-muted-foreground">Return</dt>
          <dd className={cn('font-mono font-semibold', up ? 'text-profit' : 'text-loss')}>{fmtPct(bot.returnPct)}</dd>
        </div>
        <div>
          <dt className="text-[11px] text-muted-foreground">Trades</dt>
          <dd className="font-mono font-semibold text-foreground">{bot.trades}</dd>
        </div>
        <div>
          <dt className="text-[11px] text-muted-foreground">Win rate</dt>
          <dd className="font-mono font-semibold text-foreground">{bot.winRate === null ? '–' : `${Math.round(bot.winRate)}%`}</dd>
        </div>
      </dl>
      <TrackRecord days={bot.daysLive} />
    </Link>
  );
}

const Bots = () => {
  const [family, setFamily] = useState<BotFamily | 'all'>('all');
  const runs = usePreviewRuns();
  const running = useMemo(() => new Set(runs.map(r => r.slug)), [runs]);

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
            Run a strategy on your own Hyperliquid wallet. Your funds never leave it, and you can stop the bot whenever you like.
          </p>
        </section>

        <div className="flex gap-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-4 text-sm">
          <FlaskConical className="w-5 h-5 shrink-0 text-amber-400 mt-0.5" />
          <p className="text-muted-foreground">
            <span className="font-medium text-amber-400">Preview.</span> Every figure here is a paper result: test accounts with no real money, running since 16 Nov,
            last updated {asOf}. Nothing on these pages trades or asks you to sign anything yet.
          </p>
        </div>

        <section aria-label="How it works" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {HOW.map((h, i) => (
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
          {family !== 'all' && <p className="text-sm text-muted-foreground">{FAMILIES[family].blurb}</p>}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map(b => (
              <BotCard key={b.slug} bot={b} running={running.has(b.slug)} />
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
