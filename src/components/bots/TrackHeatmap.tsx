import { motion, useReducedMotion } from 'motion/react';
import { cn } from '@/lib/utils';
import { TRACK_RECORD_TARGET_DAYS, type Bot } from '@/lib/botsCatalog';

// The 90-day track record as a heatmap, one square per day since the bot started,
// coloured by that day's P&L: three rows of 30 days, read left to right.
// The column-by-column reveal follows Rare UI's contribution heatmap (rareui.com).

const DAY = 864e5;
const PER_ROW = 30;

/** Share of the starting balance (in %) at which each shade starts. */
const SHADES = [0.05, 0.4, 1, 2];
const ALPHA = [0.28, 0.5, 0.75, 1];

function shade(pnl: number, startBalance: number): { background: string } | null {
  const pct = (Math.abs(pnl) / startBalance) * 100;
  let level = -1;
  SHADES.forEach((s, i) => pct >= s && (level = i));
  if (level < 0) return null; // a flat day
  const tone = pnl >= 0 ? '--profit' : '--loss';
  return { background: `hsl(var(${tone}) / ${ALPHA[level]})` };
}

export interface HeatmapDay {
  index: number;
  date: string;
  pnl: number | null;
}

export function TrackHeatmap({
  bot,
  active,
  onActive,
  className,
}: {
  bot: Bot;
  active: number | null;
  onActive: (day: HeatmapDay | null) => void;
  className?: string;
}) {
  const reduced = useReducedMotion() ?? false;
  const startMs = Math.floor(Date.parse(`${bot.started}Z`) / DAY) * DAY;
  const byDate = new Map(bot.days.map(d => [d.date, d.pnl]));
  const today = bot.days.length - 1;
  const cells: HeatmapDay[] = Array.from({ length: TRACK_RECORD_TARGET_DAYS }, (_, i) => {
    const date = new Date(startMs + i * DAY).toISOString().slice(0, 10);
    return { index: i, date, pnl: i <= today ? (byDate.get(date) ?? 0) : null };
  });
  const up = bot.days.filter(d => d.pnl > 0).length;
  const down = bot.days.filter(d => d.pnl < 0).length;

  return (
    <div
      role="img"
      aria-label={`${bot.days.length} of ${TRACK_RECORD_TARGET_DAYS} days: ${up} up, ${down} down`}
      className={cn('grid gap-[2px]', className)}
      style={{ gridTemplateColumns: `repeat(${PER_ROW}, minmax(0, 1fr))` }}
      onMouseLeave={() => onActive(null)}
    >
      {cells.map(c => {
        const filled = c.pnl !== null;
        const style = filled ? shade(c.pnl!, bot.startBalance) : null;
        return (
          <motion.button
            type="button"
            key={c.index}
            aria-hidden
            tabIndex={-1}
            initial={reduced ? false : { opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1], delay: reduced ? 0 : (c.index % PER_ROW) * 0.012 }}
            onMouseEnter={() => onActive(c)}
            onFocus={() => onActive(c)}
            onClick={() => onActive(active === c.index ? null : c)}
            className={cn(
              'aspect-square w-full rounded-[2px] outline-none',
              !filled && 'bg-secondary/50',
              filled && !style && 'bg-muted-foreground/25',
              c.index === today && 'ring-1 ring-foreground/80',
              active === c.index && 'ring-1 ring-primary',
            )}
            style={style ?? undefined}
          />
        );
      })}
    </div>
  );
}
