import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowLeft, Check, Info, Play, Square } from 'lucide-react';
import { Header } from '@/components/Header';
import { OpenSourceLinks } from '@/components/OpenSourceLinks';
import { CoinIcon } from '@/components/CoinIcon';
import { Button } from '@/components/ui/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { BotMark, FamilyTag, PaperTag, TrackRecord } from '@/components/bots/BotParts';
import { RunBotDialog } from '@/components/bots/RunBotDialog';
import { BUILDER_FEE_BPS, TRACK_RECORD_TARGET_DAYS, botBySlug, fmtPct, monthlyFee, type Bot } from '@/lib/botsCatalog';
import { startRun, stopRun, usePreviewRuns } from '@/lib/botRuns';
import { cn, formatCurrency } from '@/lib/utils';
import NotFound from './NotFound';

function Tile({ label, value, tone }: { label: string; value: string; tone?: 'up' | 'down' }) {
  return (
    <div className="bg-card border border-border rounded-lg p-3 sm:p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn('mt-1 text-lg sm:text-xl font-mono font-bold truncate', tone === 'up' ? 'text-profit' : tone === 'down' ? 'text-loss' : 'text-foreground')}>
        {value}
      </p>
    </div>
  );
}

function EquityChart({ bot }: { bot: Bot }) {
  const up = bot.pnl >= 0;
  const color = up ? 'hsl(var(--profit))' : 'hsl(var(--loss))';
  // Before `tradesUntilMs` the dashboard kept no readings, only trades: that stretch is
  // the balance after each closed trade, drawn as steps. Both series share the joining point.
  const { data, cut } = useMemo(() => {
    const cut = bot.tradesUntilMs;
    const rows = bot.series.map(([t, e], i) => {
      const inTrades = cut !== null && t < cut;
      const joins = cut !== null && !inTrades && (i === 0 || bot.series[i - 1][0] < cut);
      return { t, trades: inTrades || joins ? e : null, equity: inTrades ? null : e };
    });
    return { data: rows, cut };
  }, [bot]);
  const day = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  return (
    <div className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id="bot-eq" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.25} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="hsl(var(--border))" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="t"
            type="number"
            domain={['dataMin', 'dataMax']}
            tickFormatter={day}
            stroke="hsl(var(--muted-foreground))"
            fontSize={11}
            tickLine={false}
            axisLine={false}
            minTickGap={40}
          />
          <YAxis
            domain={['auto', 'auto']}
            tickFormatter={v => formatCurrency(v)}
            stroke="hsl(var(--muted-foreground))"
            fontSize={11}
            tickLine={false}
            axisLine={false}
            width={64}
          />
          <Tooltip
            content={({ active, payload }) => {
              const row = payload?.[0]?.payload as { t: number; equity: number | null; trades: number | null } | undefined;
              const v = row?.equity ?? row?.trades ?? null;
              if (!active || !row || v === null) return null;
              return (
                <div className="rounded-lg border border-border bg-card px-3 py-2 text-xs shadow-md">
                  <p className="text-muted-foreground">
                    {new Date(row.t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  </p>
                  <p className="font-mono font-semibold text-foreground">{formatCurrency(v)}</p>
                  {row.equity === null && <p className="text-muted-foreground">after a closed trade</p>}
                </div>
              );
            }}
          />
          <Area type="stepAfter" dataKey="trades" stroke={color} strokeWidth={1.5} strokeOpacity={0.7} fill="url(#bot-eq)" isAnimationActive={false} />
          <Area type="linear" dataKey="equity" stroke={color} strokeWidth={2} fill="url(#bot-eq)" />
        </AreaChart>
      </ResponsiveContainer>
      {cut !== null && (
        <p className="mt-1 text-[11px] text-muted-foreground">
          Up to {new Date(cut).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}: balance after each closed trade. After that: account value
          including open positions.
        </p>
      )}
    </div>
  );
}

function short(a: string) {
  return `${a.slice(0, 6)}…${a.slice(-4)}`;
}

const BotDetail = () => {
  const { slug } = useParams();
  const bot = botBySlug(slug);
  const runs = usePreviewRuns();
  const [runOpen, setRunOpen] = useState(false);
  const [stopFor, setStopFor] = useState<string | null>(null);

  if (!bot) return <NotFound />;

  const mine = runs.filter(r => r.slug === bot.slug);
  const up = bot.pnl >= 0;
  const feePer10k = monthlyFee(bot, 10_000);

  const notes: string[] = [
    `Live for ${Math.floor(bot.daysLive)} days. We want at least ${TRACK_RECORD_TARGET_DAYS} days of results before offering any bot for real money.`,
    'Paper fills assume the price on screen. Real orders pay the spread and can slip, so real results will be lower.',
  ];
  if (bot.liveSharpe !== null && bot.btSharpe !== null && bot.liveSharpe > bot.btSharpe * 2) {
    notes.push(
      `It is running well above its backtest (Sharpe ${bot.liveSharpe.toFixed(1)} live over ${bot.sharpeDays} days, ${bot.btSharpe.toFixed(1)} in testing). Short records often do; expect it to come back toward the backtest.`,
    );
  }
  if (bot.excluded > 0) {
    notes.push(`${bot.excluded} trades are left out of these figures. The public version will count every trade.`);
  }

  return (
    <div className="min-h-screen bg-background grid-bg">
      <Header />

      <main className="container mx-auto px-4 py-8 space-y-6">
        <Link to="/bots" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="w-4 h-4" /> All bots
        </Link>

        <section className="flex items-start gap-4">
          <BotMark bot={bot} size={48} />
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-2xl font-bold text-foreground">{bot.title}</h2>
              <FamilyTag family={bot.family} />
              <PaperTag />
            </div>
            <p className="text-muted-foreground">{bot.tagline}</p>
          </div>
        </section>

        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 space-y-6">
            <section className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <Tile label="Return" value={fmtPct(bot.returnPct)} tone={up ? 'up' : 'down'} />
              <Tile label="Profit" value={formatCurrency(bot.pnl, true, true)} tone={up ? 'up' : 'down'} />
              <Tile label="Trades" value={String(bot.trades)} />
              <Tile label="Win rate" value={bot.winRate === null ? '–' : `${Math.round(bot.winRate)}%`} />
              <Tile label="Worst drop" value={`-${bot.mdd.toFixed(1)}%`} />
              <Tile label="Profit factor" value={bot.pf === null ? '–' : bot.pf.toFixed(2)} />
            </section>

            <section className="bg-card border border-border rounded-lg p-4 space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                <h3 className="font-medium text-foreground">Account value</h3>
                <span className="text-xs text-muted-foreground">Paper account, started at {formatCurrency(bot.startBalance)}</span>
              </div>
              <EquityChart bot={bot} />
            </section>

            <section className="bg-card border border-border rounded-lg p-4 space-y-3">
              <h3 className="font-medium text-foreground">The rules</h3>
              <ul className="space-y-2">
                {bot.rules.map(r => (
                  <li key={r} className="flex gap-2.5 text-sm text-muted-foreground">
                    <Check className="w-4 h-4 shrink-0 mt-0.5 text-primary" />
                    <span>{r}</span>
                  </li>
                ))}
              </ul>
              {bot.coins && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {bot.coins.map(c => (
                    <span key={c} className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-2 py-1 text-xs text-foreground">
                      <CoinIcon coin={c} size="sm" />
                      {c.replace('xyz:', '')}
                    </span>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-4 space-y-2">
              <h3 className="flex items-center gap-2 font-medium text-amber-400">
                <Info className="w-4 h-4" /> Read before you run it
              </h3>
              <ul className="space-y-1.5 text-sm text-muted-foreground list-disc pl-5">
                {notes.map(n => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            </section>
          </div>

          <aside className="lg:sticky lg:top-28 self-start bg-card border border-border rounded-lg p-4 space-y-4">
            <h3 className="font-semibold text-foreground">Run on your wallet</h3>

            {mine.length > 0 && (
              <div className="space-y-2">
                {mine.map(r => (
                  <div key={r.address} className="flex items-center justify-between gap-2 rounded-md border border-profit/30 bg-profit/5 px-3 py-2">
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 text-sm text-foreground">
                        <span className="h-2 w-2 rounded-full bg-profit" /> Running
                      </p>
                      <p className="font-mono text-xs text-muted-foreground">{short(r.address)}</p>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => setStopFor(r.address)}>
                      <Square className="w-3.5 h-3.5 mr-1.5" /> Stop
                    </Button>
                  </div>
                ))}
                <p className="text-[11px] text-muted-foreground">Preview run, kept in this browser only. Nothing is trading.</p>
              </div>
            )}

            <ul className="space-y-2.5 text-sm">
              <li className="flex gap-2.5">
                <Check className="w-4 h-4 shrink-0 mt-0.5 text-primary" />
                <span className="text-muted-foreground">Your funds stay in your wallet. The bot’s key can trade but cannot withdraw.</span>
              </li>
              <li className="flex gap-2.5">
                <Check className="w-4 h-4 shrink-0 mt-0.5 text-primary" />
                <span className="text-muted-foreground">One bot per wallet. Use another wallet to run a second bot.</span>
              </li>
              <li className="flex gap-2.5">
                <Check className="w-4 h-4 shrink-0 mt-0.5 text-primary" />
                <span className="text-muted-foreground">
                  Fee: {(BUILDER_FEE_BPS / 100).toFixed(2)}% on each order the bot sends, about{' '}
                  <span className="font-mono text-foreground">{formatCurrency(feePer10k)}</span> a month per $10,000 at its recent pace.
                </span>
              </li>
              <li className="flex gap-2.5">
                <Check className="w-4 h-4 shrink-0 mt-0.5 text-primary" />
                <span className="text-muted-foreground">Stop any time. Stopping closes the bot’s positions at market.</span>
              </li>
            </ul>

            <Button className="w-full" onClick={() => setRunOpen(true)}>
              <Play className="w-4 h-4 mr-2" /> Run this bot
            </Button>
            <TrackRecord days={bot.daysLive} />
          </aside>
        </div>
      </main>

      <footer className="border-t border-border mt-12 py-6">
        <div className="container mx-auto px-4 text-center">
          <p className="text-xs text-muted-foreground">
            <span className="font-medium text-foreground">HyperTrader</span> • Paper results, not a forecast • Not financial advice<OpenSourceLinks />
          </p>
        </div>
      </footer>

      <RunBotDialog bot={bot} open={runOpen} onOpenChange={setRunOpen} onStarted={address => startRun(address, bot.slug)} />

      <AlertDialog open={stopFor !== null} onOpenChange={o => !o && setStopFor(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Stop {bot.title}?</AlertDialogTitle>
            <AlertDialogDescription>
              The bot closes all of its open positions at market price and cancels its resting orders. Your funds stay in your wallet. Prices can move while it closes,
              so the final result may differ from what you see now.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep running</AlertDialogCancel>
            <AlertDialogAction
              className="bg-loss text-white hover:bg-loss/90"
              onClick={() => {
                if (stopFor) stopRun(stopFor);
                setStopFor(null);
              }}
            >
              Stop and close positions
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default BotDetail;
