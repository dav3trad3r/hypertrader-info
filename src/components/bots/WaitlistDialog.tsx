import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCircle2, Loader2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { CONSENT_TEXT, joinWaitlist, type WaitlistResult } from '@/lib/waitlist';
import { TRACK_RECORD_TARGET_DAYS, type Bot } from '@/lib/botsCatalog';
import { cn } from '@/lib/utils';

const ERRORS: Record<Exclude<WaitlistResult, 'ok'>, string> = {
  email: 'That email address doesn’t look right.',
  slow: 'Too many tries from here. Wait a few minutes and try again.',
  error: 'Something went wrong. Try again in a moment.',
};

export function WaitlistDialog({
  open,
  onOpenChange,
  bots,
  preselect,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  bots: Bot[];
  /** bot slug when opened from a card */
  preselect: string | null;
}) {
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState(''); // never shown: a trap for form-filling bots
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [state, setState] = useState<'idle' | 'sending' | 'done'>('idle');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setPicked(new Set(preselect ? [preselect] : []));
      setState('idle');
      setError(null);
    }
  }, [open, preselect]);

  const toggle = (slug: string) =>
    setPicked(prev => {
      const next = new Set(prev);
      if (next.has(slug)) next.delete(slug);
      else next.add(slug);
      return next;
    });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setState('sending');
    const result = await joinWaitlist({ email, bots: [...picked], source: preselect ? 'card' : 'page', website });
    if (result === 'ok') setState('done');
    else {
      setState('idle');
      setError(ERRORS[result]);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {state === 'done' ? (
          <div className="space-y-4 py-2 text-center">
            <CheckCircle2 className="mx-auto h-10 w-10 text-profit" />
            <DialogHeader className="space-y-2 sm:text-center">
              <DialogTitle>You’re on the list</DialogTitle>
              <DialogDescription>
                We’ll email {email} when {picked.size === 1 ? 'that bot finishes' : 'bots finish'} {TRACK_RECORD_TARGET_DAYS} days on paper.
                Every email has an unsubscribe link.
              </DialogDescription>
            </DialogHeader>
            <Button className="w-full" onClick={() => onOpenChange(false)}>
              Done
            </Button>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-5">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Bell className="h-5 w-5 text-primary" /> Get notified
              </DialogTitle>
              <DialogDescription>
                We’ll email you when a bot finishes its {TRACK_RECORD_TARGET_DAYS} days and opens up to run on your own wallet. Tick the ones you
                care about, or leave them all for any bot.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-2">
              <Label htmlFor="waitlist-email">Email</Label>
              <Input
                id="waitlist-email"
                type="email"
                autoComplete="email"
                inputMode="email"
                required
                maxLength={254}
                placeholder="you@example.com"
                value={email}
                onChange={e => setEmail(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium text-foreground">
                Bots <span className="font-normal text-muted-foreground">(optional)</span>
              </p>
              <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto pr-1">
                {bots.map(b => (
                  <button
                    key={b.slug}
                    type="button"
                    aria-pressed={picked.has(b.slug)}
                    onClick={() => toggle(b.slug)}
                    className={cn(
                      'rounded-full border px-2.5 py-1 text-xs transition-colors',
                      picked.has(b.slug) ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {b.title}
                  </button>
                ))}
              </div>
            </div>

            {/* not for people; see `website` above */}
            <input
              type="text"
              name="website"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              value={website}
              onChange={e => setWebsite(e.target.value)}
              className="absolute -left-[9999px] h-px w-px opacity-0"
            />

            {error && <p className="text-sm text-loss">{error}</p>}

            <div className="space-y-2">
              <Button type="submit" className="w-full" disabled={state === 'sending'}>
                {state === 'sending' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Bell className="mr-2 h-4 w-4" />}
                Notify me
              </Button>
              <p className="text-center text-xs text-muted-foreground">
                {CONSENT_TEXT}{' '}
                <Link to="/privacy" className="underline underline-offset-2 hover:text-foreground" onClick={() => onOpenChange(false)}>
                  Privacy
                </Link>
              </p>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
