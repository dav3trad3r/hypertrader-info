import { Brain, Check, LineChart, Grid3x3, ScanLine, Layers, Sunrise } from 'lucide-react';
import { cn } from '@/lib/utils';
import { BasketLogo } from '@/components/BasketLogo';
import { CoinIcon } from '@/components/CoinIcon';
import { FAMILIES, TRACK_RECORD_TARGET_DAYS, type Bot, type BotFamily, type BotProtocol } from '@/lib/botsCatalog';
import hyperliquidMark from '@/assets/hyperliquid.png';
import bsktsMark from '@/assets/bskts.svg';

const FAMILY_ICON: Record<BotFamily, typeof Brain> = {
  gap: ScanLine,
  breakout: Sunrise,
  trend: LineChart,
  basket: Layers,
  grid: Grid3x3,
  ai: Brain,
};

/** The bot's mark: its markets' logos where it trades a few, else its family icon. */
export function BotMark({ bot, size = 36 }: { bot: Bot; size?: number }) {
  if (bot.coins && bot.coins.length === 1) {
    return (
      <span className="inline-flex shrink-0 items-center justify-center rounded-lg bg-secondary" style={{ width: size, height: size }}>
        <CoinIcon coin={bot.coins[0]} size={size >= 40 ? 'lg' : 'md'} />
      </span>
    );
  }
  if (bot.coins && bot.coins.length > 1) {
    return (
      <span className="inline-flex shrink-0 items-center" style={{ height: size }}>
        <BasketLogo symbols={bot.coins} size={size} max={3} reserve />
      </span>
    );
  }
  const Icon = FAMILY_ICON[bot.family];
  return (
    <span className="inline-flex shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary" style={{ width: size, height: size }}>
      <Icon className="w-1/2 h-1/2" />
    </span>
  );
}

const PROTOCOLS: Record<BotProtocol, { name: string; mark: string }> = {
  hyperliquid: { name: 'Hyperliquid', mark: hyperliquidMark },
  bskts: { name: 'bskts', mark: bsktsMark },
};

/** The protocol the bot trades on, with its mark. */
export function ProtocolTag({ protocol, className }: { protocol: BotProtocol; className?: string }) {
  const p = PROTOCOLS[protocol];
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground', className)}>
      <img src={p.mark} alt="" width={14} height={14} className="h-3.5 w-3.5 rounded-[3px]" />
      {p.name}
    </span>
  );
}

/** Whether the bot passed a profitable backtest before its paper run; the note on hover. */
export function BacktestTag({ bot, className }: { bot: Bot; className?: string }) {
  const passed = bot.btSharpe !== null && bot.btSharpe > 0;
  const hint = passed
    ? `Profitable backtest, Sharpe ${bot.btSharpe!.toFixed(2)}${bot.btNote ? `: ${bot.btNote}` : ''}`
    : 'Claude makes its decisions live, so they cannot be replayed on past data. The 90 days on paper are its test.';
  return (
    <span
      title={hint}
      className={cn(
        'inline-flex cursor-help items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium',
        passed ? 'bg-profit/10 text-profit' : 'bg-secondary text-muted-foreground',
        className,
      )}
    >
      {passed && <Check className="h-3 w-3" />}
      {passed ? 'Backtested' : 'Paper only'}
    </span>
  );
}

export function FamilyTag({ family, className }: { family: BotFamily; className?: string }) {
  return (
    <span className={cn('inline-flex items-center rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium text-muted-foreground', className)}>
      {FAMILIES[family].label}
    </span>
  );
}

export function PaperTag({ className }: { className?: string }) {
  return (
    <span
      className={cn('inline-flex items-center rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-400', className)}
      title="Results from a test account with no real money"
    >
      Paper
    </span>
  );
}

/** Equity line for cards: no axes, coloured by the bot's result. */
export function Sparkline({ points, up, className, height = 44 }: { points: [number, number][]; up: boolean; className?: string; height?: number }) {
  if (points.length < 2) return null;
  const w = 200;
  const xs = points.map(p => p[0]);
  const ys = points.map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  const y0 = Math.min(...ys), y1 = Math.max(...ys);
  const sx = (x: number) => (x1 === x0 ? 0 : ((x - x0) / (x1 - x0)) * w);
  const sy = (y: number) => (y1 === y0 ? height / 2 : height - 2 - ((y - y0) / (y1 - y0)) * (height - 4));
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${sx(p[0]).toFixed(1)},${sy(p[1]).toFixed(1)}`).join(' ');
  const stroke = up ? 'hsl(var(--profit))' : 'hsl(var(--loss))';
  return (
    <svg viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" className={cn('w-full', className)} style={{ height }} aria-hidden="true">
      <path d={`${d} L${w},${height} L0,${height} Z`} fill={stroke} opacity={0.08} />
      <path d={d} fill="none" stroke={stroke} strokeWidth={1.6} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** Days of paper results against the target before real money. */
export function TrackRecord({ days, endsAt, className }: { days: number; endsAt?: Date; className?: string }) {
  const share = Math.min(1, days / TRACK_RECORD_TARGET_DAYS);
  return (
    <div className={cn('space-y-1', className)}>
      <div className="flex justify-between text-[11px] text-muted-foreground">
        <span className="font-mono">
          {Math.floor(days)} of {TRACK_RECORD_TARGET_DAYS} days
        </span>
        {endsAt ? (
          <span>Ends {endsAt.toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' })}</span>
        ) : (
          <span>Track record</span>
        )}
      </div>
      <div className="h-1 rounded-full bg-secondary overflow-hidden">
        <div className="h-full rounded-full bg-primary/70" style={{ width: `${Math.max(2, share * 100)}%` }} />
      </div>
    </div>
  );
}
