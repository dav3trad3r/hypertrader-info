import { useEffect, useMemo, useState } from 'react';
import { Bell, FlaskConical, History, LineChart, Wallet } from 'lucide-react';
import { Header } from '@/components/Header';
import { OpenSourceLinks } from '@/components/OpenSourceLinks';
import { BotCard } from '@/components/bots/BotCard';
import { WaitlistDialog } from '@/components/bots/WaitlistDialog';
import { Button } from '@/components/ui/button';
import { FAMILIES, TRACK_RECORD_TARGET_DAYS, type BotFamily } from '@/lib/botsCatalog';
import { useBotsFeed, type FeedStatus } from '@/hooks/useBotsFeed';
import { track, usePageInsights } from '@/lib/insights';
import { cn } from '@/lib/utils';

const FAMILY_ORDER: BotFamily[] = ['gap', 'breakout', 'trend', 'basket', 'grid', 'ai'];

const PLAN = [
  {
    icon: History,
    title: 'Passed a backtest',
    body: 'Every rule-based bot made money in a backtest on past market data (52 days to two years, depending on the bot) before it got a paper account. The two AI bots can’t be replayed that way, so paper is their test.',
  },
  {
    icon: FlaskConical,
    title: `${TRACK_RECORD_TARGET_DAYS} days on paper`,
    body: 'Every bot trades a test account with no real money, under the same rules it would follow for you.',
  },
  {
    icon: LineChart,
    title: 'A track record you can watch',
    body: 'Return, APY, Sharpe and every day’s P&L, live from the bots, so you can judge each one before it touches your money.',
  },
  {
    icon: Wallet,
    title: 'Then on your wallet',
    body: `Bots that finish the ${TRACK_RECORD_TARGET_DAYS} days in profit open up to run on your own Hyperliquid wallet. Your funds stay in it.`,
  },
];

function FeedPill({ status, asOf }: { status: FeedStatus; asOf: Date }) {
  const when = asOf.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs',
        status === 'live' ? 'border-profit/30 bg-profit/10 text-profit' : 'border-border text-muted-foreground',
      )}
      title={status === 'live' ? 'Figures update every few seconds' : undefined}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', status === 'live' ? 'bg-profit' : 'bg-muted-foreground/60')} />
      {status === 'live' ? 'Live' : status === 'connecting' ? 'Connecting…' : `Updated ${when}`}
    </span>
  );
}

const Bots = () => {
  const [family, setFamily] = useState<BotFamily | 'all'>('all');
  const [notify, setNotify] = useState<{ open: boolean; bot: string | null }>({ open: false, bot: null });
  const { bots, asOf, status, fromFeed } = useBotsFeed();
  usePageInsights();

  // its own title and description, for search results and shared links
  useEffect(() => {
    const title = document.title;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    const description = meta?.content;
    document.title = 'Trading bots: live 90-day track records | HyperTrader';
    meta?.setAttribute(
      'content',
      'Hyperliquid trading bots that passed a profitable backtest, building a 90-day paper track record live: return, APY, Sharpe and daily P&L.',
    );
    return () => {
      document.title = title;
      if (meta && description !== undefined) meta.setAttribute('content', description);
    };
  }, []);

  const shown = useMemo(
    () =>
      bots
        .filter(b => family === 'all' || b.family === family)
        .sort((a, b) => FAMILY_ORDER.indexOf(a.family) - FAMILY_ORDER.indexOf(b.family) || b.returnPct - a.returnPct),
    // sort on the saved copy, once more when the live figures arrive, and on a filter change;
    // not on every tick, so cards don't jump
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [family, bots.length, fromFeed],
  );
  const byId = useMemo(() => new Map(bots.map(b => [b.id, b])), [bots]);
  // the form lists every bot, whatever the filter, in page order
  const allBots = useMemo(
    () => [...bots].sort((a, b) => FAMILY_ORDER.indexOf(a.family) - FAMILY_ORDER.indexOf(b.family)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bots.length],
  );
  const openNotify = (bot: string | null) => {
    setNotify({ open: true, bot });
    track('notify', bot ? { bot } : {});
  };

  const counts = useMemo(() => {
    const c: Partial<Record<BotFamily, number>> = {};
    for (const b of bots) c[b.family] = (c[b.family] ?? 0) + 1;
    return c;
  }, [bots]);

  return (
    <div className="min-h-screen bg-background grid-bg">
      <Header />

      <main className="container mx-auto px-4 py-8 space-y-8">
        <section className="max-w-3xl space-y-3">
          <h2 className="text-2xl sm:text-3xl font-bold text-foreground">Trading bots</h2>
          <p className="text-muted-foreground">
            Every rule-based bot here passed a profitable backtest first. Now each one is building a {TRACK_RECORD_TARGET_DAYS}-day track record on
            paper, live. The ones that finish in profit will be available to run on your own Hyperliquid wallet.
          </p>
          <Button onClick={() => openNotify(null)} className="mt-1">
            <Bell className="mr-2 h-4 w-4" /> Get notified
          </Button>
        </section>

        <section aria-label="The plan" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
                  onClick={() => {
                    setFamily(f);
                    track('filter', { value: f });
                  }}
                  className={cn(
                    'rounded-full border px-3 py-1 text-sm transition-colors',
                    family === f ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:text-foreground',
                  )}
                >
                  {f === 'all' ? 'All' : FAMILIES[f].label}
                  <span className="ml-1.5 font-mono text-xs opacity-70">{f === 'all' ? bots.length : counts[f] ?? 0}</span>
                </button>
              ))}
            </div>
            <FeedPill status={status} asOf={asOf} />
          </div>
          {family !== 'all' && <p className="text-sm text-muted-foreground">{FAMILIES[family].blurb}</p>}

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {shown.map(b => (
              <BotCard key={b.slug} bot={byId.get(b.id) ?? b} onNotify={openNotify} />
            ))}
          </div>
        </section>
      </main>

      <WaitlistDialog
        open={notify.open}
        onOpenChange={open => setNotify(n => ({ ...n, open }))}
        bots={allBots}
        preselect={notify.bot}
      />

      <footer className="border-t border-border mt-12 py-6">
        <div className="container mx-auto px-4 text-center">
          <p className="text-xs text-muted-foreground">
            <span className="font-medium text-foreground">HyperTrader</span> • Paper results, not a forecast • Not financial advice • Counters by{' '}
            <a href="https://rareui.com" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-foreground">
              Rare UI
            </a>
            <OpenSourceLinks />
          </p>
        </div>
      </footer>
    </div>
  );
};

export default Bots;
