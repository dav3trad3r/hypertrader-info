import { useEffect, useMemo, useState } from 'react';
import { Check, AlertTriangle, Loader2, Wallet, KeyRound, Percent, Play, Circle } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn, formatCurrency } from '@/lib/utils';
import { fetchPortfolio, isValidAddress, postInfoDirect } from '@/lib/hyperliquid';
import { BUILDER_FEE_BPS, botBySlug, monthlyFee, type Bot } from '@/lib/botsCatalog';
import { runForAddress } from '@/lib/botRuns';

// PREVIEW of the deploy flow. Steps 1-2 are real read-only checks against
// Hyperliquid; steps 3-5 describe what the user will sign and sign nothing.

interface Eip1193 {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
}

interface Position { coin: string; szi: string }

interface Checks {
  accountValue: number | null;
  /** positions in coins this bot trades */
  clashes: { coin: string; size: number }[];
  error?: string;
}

const STEPS = [
  { title: 'Wallet', icon: Wallet },
  { title: 'Checks', icon: Check },
  { title: 'Trading key', icon: KeyRound },
  { title: 'Fee', icon: Percent },
  { title: 'Start', icon: Play },
] as const;

function short(a: string) {
  return `${a.slice(0, 6)}…${a.slice(-4)}`;
}

async function runChecks(address: string, bot: Bot): Promise<Checks> {
  const dexes = new Set<string>();
  if (bot.coins === null) dexes.add('xyz');
  else for (const c of bot.coins) dexes.add(c.includes(':') ? c.split(':')[0] : '');
  const [portfolio, ...states] = await Promise.all([
    fetchPortfolio(address),
    ...[...dexes].map(dex =>
      postInfoDirect(dex ? { type: 'clearinghouseState', user: address, dex } : { type: 'clearinghouseState', user: address })
        .then(r => (r.ok ? r.json() : null))
        .catch(() => null),
    ),
  ]);
  const positions: Position[] = states.flatMap(s => (s?.assetPositions ?? []).map((p: { position: Position }) => p.position));
  const watched = bot.coins === null ? null : new Set(bot.coins);
  const clashes = positions
    .filter(p => parseFloat(p.szi) !== 0 && (watched === null ? p.coin.startsWith('xyz:') : watched.has(p.coin)))
    .map(p => ({ coin: p.coin, size: parseFloat(p.szi) }));
  return { accountValue: portfolio?.accountValue ?? null, clashes };
}

function Row({ ok, warn, children }: { ok?: boolean; warn?: boolean; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2.5 text-sm">
      <span className={cn('mt-0.5 shrink-0', ok ? 'text-profit' : warn ? 'text-amber-400' : 'text-muted-foreground')}>
        {ok ? <Check className="w-4 h-4" /> : warn ? <AlertTriangle className="w-4 h-4" /> : <Circle className="w-4 h-4" />}
      </span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function RunBotDialog({
  bot,
  open,
  onOpenChange,
  onStarted,
}: {
  bot: Bot;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onStarted: (address: string) => void;
}) {
  const [step, setStep] = useState(0);
  const [address, setAddress] = useState('');
  const [pasted, setPasted] = useState('');
  const [connectError, setConnectError] = useState<string | null>(null);
  const [checks, setChecks] = useState<Checks | null>(null);
  const [checking, setChecking] = useState(false);
  const eth = (typeof window !== 'undefined' ? (window as unknown as { ethereum?: Eip1193 }).ethereum : undefined) ?? null;

  useEffect(() => {
    if (!open) {
      setStep(0);
      setChecks(null);
      setConnectError(null);
    }
  }, [open]);

  useEffect(() => {
    if (step !== 1 || !address) return;
    let cancelled = false;
    setChecking(true);
    setChecks(null);
    runChecks(address, bot)
      .then(c => !cancelled && setChecks(c))
      .catch(e => !cancelled && setChecks({ accountValue: null, clashes: [], error: String(e) }))
      .finally(() => !cancelled && setChecking(false));
    return () => {
      cancelled = true;
    };
  }, [step, address, bot]);

  const connect = async () => {
    setConnectError(null);
    try {
      const accounts = (await eth!.request({ method: 'eth_requestAccounts' })) as string[];
      if (accounts?.[0]) {
        setAddress(accounts[0]);
        setStep(1);
      }
    } catch (e) {
      setConnectError(e instanceof Error ? e.message : 'The wallet did not connect');
    }
  };

  const takePasted = () => {
    const a = pasted.trim();
    if (!isValidAddress(a)) {
      setConnectError('That is not a wallet address');
      return;
    }
    setAddress(a);
    setStep(1);
  };

  const balance = checks?.accountValue ?? 0;
  const fee = useMemo(() => monthlyFee(bot, balance > 0 ? balance : 1000), [bot, balance]);
  const existing = address ? runForAddress(address) : undefined;
  const blocked = (checks?.clashes.length ?? 0) > 0 || !!existing;
  const keyName = `ht-${bot.slug}`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Run {bot.title}</DialogTitle>
          <DialogDescription>Preview: nothing here is signed or sent.</DialogDescription>
        </DialogHeader>

        {/* Steps */}
        <ol className="grid grid-cols-5 gap-1 text-[11px]">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex flex-col items-center gap-1 text-center">
              <span
                className={cn(
                  'flex h-7 w-7 items-center justify-center rounded-full border',
                  i < step ? 'border-primary bg-primary text-primary-foreground' : i === step ? 'border-primary text-primary' : 'border-border text-muted-foreground',
                )}
              >
                {i < step ? <Check className="w-3.5 h-3.5" /> : <s.icon className="w-3.5 h-3.5" />}
              </span>
              <span className={cn(i === step ? 'text-foreground' : 'text-muted-foreground')}>{s.title}</span>
            </li>
          ))}
        </ol>

        <div className="min-h-[190px] rounded-lg border border-border bg-secondary/30 p-4 space-y-3">
          {step === 0 && (
            <>
              <p className="text-sm text-muted-foreground">
                The bot trades the Hyperliquid account of the wallet you connect. One bot per wallet, so a fresh wallet keeps its results clean.
              </p>
              {eth && (
                <Button className="w-full" onClick={connect}>
                  <Wallet className="w-4 h-4 mr-2" /> Connect browser wallet
                </Button>
              )}
              <div className="flex gap-2">
                <Input
                  placeholder={eth ? 'or paste an address (0x…)' : 'Paste a wallet address (0x…)'}
                  value={pasted}
                  onChange={e => setPasted(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && takePasted()}
                  className="font-mono text-xs"
                />
                <Button variant="secondary" onClick={takePasted}>
                  Use
                </Button>
              </div>
              {connectError && <p className="text-xs text-loss">{connectError}</p>}
            </>
          )}

          {step === 1 && (
            <>
              <p className="text-xs text-muted-foreground">
                Checking <span className="font-mono text-foreground">{short(address)}</span> on Hyperliquid
              </p>
              {checking && (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="w-4 h-4 animate-spin" /> Reading the account…
                </div>
              )}
              {checks?.error && <Row warn>Could not read the account: {checks.error}</Row>}
              {checks && !checks.error && (
                <div className="space-y-2.5">
                  <Row ok={(checks.accountValue ?? 0) > 0} warn={(checks.accountValue ?? 0) <= 0}>
                    {(checks.accountValue ?? 0) > 0 ? (
                      <>Hyperliquid account found, {formatCurrency(checks.accountValue!)} in it</>
                    ) : (
                      <>No funds on Hyperliquid yet. The bot needs a balance to trade.</>
                    )}
                  </Row>
                  <Row ok={checks.clashes.length === 0} warn={checks.clashes.length > 0}>
                    {checks.clashes.length > 0 ? (
                      <>
                        Open positions in this bot's markets:{' '}
                        <span className="font-mono">{checks.clashes.map(c => `${c.coin.replace('xyz:', '')} ${c.size > 0 ? 'long' : 'short'}`).join(', ')}</span>.
                        Close them first or use another wallet, so the bot and your own trades never share a position.
                      </>
                    ) : (
                      <>No open positions in this bot's markets</>
                    )}
                  </Row>
                  <Row ok={!existing} warn={!!existing}>
                    {existing ? (
                      <>
                        This wallet already runs {botBySlug(existing.slug)?.title ?? 'a bot'}. One bot per wallet: stop that one first or use another wallet.
                      </>
                    ) : (
                      <>No other hypertrader bot on this wallet</>
                    )}
                  </Row>
                </div>
              )}
            </>
          )}

          {step === 2 && (
            <div className="space-y-2.5">
              <p className="text-sm">Your main wallet approves a trading key named <span className="font-mono text-primary">{keyName}</span>.</p>
              <Row ok>It can place and cancel orders on your Hyperliquid account</Row>
              <Row ok>It cannot withdraw or send your funds anywhere</Row>
              <Row ok>You can revoke it at any time, here or on Hyperliquid</Row>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-2.5">
              <p className="text-sm">
                hypertrader charges a builder fee of <span className="font-mono text-foreground">{(BUILDER_FEE_BPS / 100).toFixed(2)}%</span> on each order the bot sends. You approve it once.
              </p>
              <Row ok>
                At this bot's recent pace, about <span className="font-mono text-foreground">{formatCurrency(fee)}</span> a month
                {balance > 0 ? <> on your {formatCurrency(balance)}</> : <> per $1,000 in the account</>}
              </Row>
              <Row>Hyperliquid's own trading fees apply on top</Row>
              <Row>You can lower or revoke the approval at any time</Row>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-2.5">
              <Row ok>
                <span className="font-mono">{short(address)}</span> runs <span className="text-foreground">{bot.title}</span>
              </Row>
              <Row ok>Your funds stay in your wallet the whole time</Row>
              <Row warn>Stopping the bot closes all of its positions at market price</Row>
              <p className="text-xs text-muted-foreground">
                Paper results so far: {bot.returnPct >= 0 ? '+' : ''}
                {bot.returnPct.toFixed(1)}% over {Math.floor(bot.daysLive)} days. Past results, especially this short, say little about what comes next.
              </p>
            </div>
          )}
        </div>

        <div className="flex justify-between gap-2">
          <Button variant="ghost" onClick={() => (step === 0 ? onOpenChange(false) : setStep(step - 1))}>
            {step === 0 ? 'Cancel' : 'Back'}
          </Button>
          {step === 1 && (
            <Button onClick={() => setStep(2)} disabled={checking || !checks || blocked}>
              Continue
            </Button>
          )}
          {(step === 2 || step === 3) && (
            <Button onClick={() => setStep(step + 1)}>
              {step === 2 ? 'Approve key' : 'Approve fee'} <span className="ml-1.5 text-[10px] opacity-70">(preview)</span>
            </Button>
          )}
          {step === 4 && (
            <Button
              onClick={() => {
                onStarted(address);
                onOpenChange(false);
              }}
            >
              <Play className="w-4 h-4 mr-1.5" /> Start bot <span className="ml-1.5 text-[10px] opacity-70">(preview)</span>
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
