import { useState } from 'react';
import { Bell } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { AnimatedCounter } from '@/components/ui/animated-counter';
import { BacktestTag, BotMark, FamilyTag, ProtocolTag, Sparkline } from '@/components/bots/BotParts';
import { TrackHeatmap, type HeatmapDay } from '@/components/bots/TrackHeatmap';
import { RATIO_MIN_DAYS, TRACK_RECORD_TARGET_DAYS, type Bot } from '@/lib/botsCatalog';
import { cn } from '@/lib/utils';
import { trackOnce } from '@/lib/insights';

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const signedUsd = (v: number) => `${v > 0 ? '+' : v < 0 ? '-' : ''}${usd.format(Math.abs(v))}`;
const shortDate = (d: Date | string) =>
  new Date(typeof d === 'string' ? `${d}T00:00:00Z` : d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' });

function Stat({ label, value, tone, hint, className }: { label: string; value: string; tone?: 'up' | 'down'; hint?: string; className?: string }) {
  return (
    <div title={hint} className={cn('px-3 py-2.5', hint && 'cursor-help', className)}>
      <dt className="text-[11px] text-muted-foreground">{label}</dt>
      <dd className={cn('mt-0.5 font-mono text-sm font-semibold', tone === 'up' ? 'text-profit' : tone === 'down' ? 'text-loss' : 'text-foreground')}>
        {value}
      </dd>
    </div>
  );
}

export function BotCard({ bot, onNotify }: { bot: Bot; onNotify?: (slug: string) => void }) {
  const [day, setDay] = useState<HeatmapDay | null>(null);
  const up = bot.pnl >= 0;
  const apyText = bot.apy === null ? '–' : `${bot.apy >= 0 ? '+' : ''}${Math.round(bot.apy).toLocaleString()}%`;
  // calendar days since the start, today included: the filled squares in the heatmap
  const dayNumber = Math.min(TRACK_RECORD_TARGET_DAYS, Math.max(1, bot.days.length));

  return (
    <Card className="flex flex-col gap-4 p-5 transition-colors hover:border-primary/40">
      {/* who */}
      <div className="flex items-start gap-3">
        <BotMark bot={bot} size={40} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-semibold leading-tight text-foreground">{bot.title}</h3>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <FamilyTag family={bot.family} />
            <BacktestTag bot={bot} />
          </div>
        </div>
        <ProtocolTag protocol={bot.protocol} />
      </div>
      <p className="-mt-1 line-clamp-2 min-h-[2.5rem] text-sm text-muted-foreground">{bot.tagline}</p>

      {/* result */}
      <div className="grid grid-cols-[auto,1fr] items-end gap-4">
        <div>
          <p className="text-[11px] text-muted-foreground">Return</p>
          <AnimatedCounter
            value={bot.returnPct}
            decimals={2}
            prefix={up ? '+' : undefined}
            suffix="%"
            className={cn('font-mono text-3xl font-bold leading-none tracking-tight', up ? 'text-profit' : 'text-loss')}
          />
          <p className="mt-1 font-mono text-xs text-muted-foreground">
            {signedUsd(bot.pnl)} <span className="opacity-70">on {usd.format(bot.startBalance).replace('.00', '')}</span>
          </p>
        </div>
        <Sparkline points={bot.series} up={up} height={56} className="min-w-0" />
      </div>

      {/* figures */}
      <dl className="grid grid-cols-3 overflow-hidden rounded-md border border-border bg-secondary/20 [&>div:nth-child(n+4)]:border-t [&>div:not(:nth-child(3n+1))]:border-l [&>div]:border-border">
        <Stat
          label="APY"
          value={apyText}
          tone={bot.apy === null ? undefined : bot.apy >= 0 ? 'up' : 'down'}
          hint={bot.apy === null ? `Shown after ${RATIO_MIN_DAYS} full days` : `Return so far x 365 / ${bot.daysLive.toFixed(1)} days. Not a forecast.`}
        />
        <Stat
          label="Sharpe"
          value={bot.sharpe === null ? '–' : bot.sharpe.toFixed(1)}
          hint={
            bot.liveSharpe === null
              ? 'Not reported for this bot yet'
              : bot.sharpe === null
                ? `Shown after ${RATIO_MIN_DAYS} full days${bot.btSharpe === null ? '' : `. Backtest: ${bot.btSharpe.toFixed(1)}`}`
                : `Live, over ${bot.sharpeDays} days${bot.btSharpe === null ? '' : `. Backtest: ${bot.btSharpe.toFixed(1)}`}`
          }
        />
        <Stat label="Worst drop" value={bot.mdd > 0 ? `-${bot.mdd.toFixed(1)}%` : '0%'} />
        <Stat label="Trades" value={String(bot.trades)} />
        <Stat label="Win rate" value={bot.winRate === null ? '–' : `${Math.round(bot.winRate)}%`} />
        <Stat label="Open now" value={String(bot.open)} />
      </dl>

      {/* the 90 days */}
      <div className="space-y-2">
        <TrackHeatmap
          bot={bot}
          active={day?.index ?? null}
          onActive={d => {
            setDay(d);
            // which bots people dig into: once per bot per visit
            if (d) trackOnce(`day:${bot.slug}`, 'day', { bot: bot.slug });
          }}
        />
        <div className="flex items-baseline justify-between gap-2 font-mono text-[11px] text-muted-foreground">
          {day ? (
            <>
              <span>
                Day {day.index + 1} · {shortDate(day.date)}
              </span>
              <span className={cn(day.pnl === null ? '' : day.pnl > 0 ? 'text-profit' : day.pnl < 0 ? 'text-loss' : '')}>
                {day.pnl === null ? 'Still to come' : signedUsd(day.pnl)}
              </span>
            </>
          ) : (
            <>
              <span>
                Day <span className="text-foreground">{dayNumber}</span> of {TRACK_RECORD_TARGET_DAYS}
              </span>
              <span className="flex items-center gap-2">
                Ends {shortDate(bot.trackRecordEnds)}
                {onNotify && (
                  <button
                    type="button"
                    onClick={() => onNotify(bot.slug)}
                    title={`Email me when ${bot.title} finishes its ${TRACK_RECORD_TARGET_DAYS} days`}
                    aria-label={`Get notified about ${bot.title}`}
                    className="-m-1 rounded-md p-1 text-muted-foreground transition-colors hover:bg-secondary hover:text-primary"
                  >
                    <Bell className="h-3.5 w-3.5" />
                  </button>
                )}
              </span>
            </>
          )}
        </div>
      </div>
    </Card>
  );
}
