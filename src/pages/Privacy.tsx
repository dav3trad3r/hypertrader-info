import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Header } from '@/components/Header';
import { OpenSourceLinks } from '@/components/OpenSourceLinks';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { removeFromWaitlist } from '@/lib/waitlist';

const UPDATED = '28 November 2026';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-lg font-semibold text-foreground">{title}</h2>
      <div className="space-y-2 text-sm leading-relaxed text-muted-foreground">{children}</div>
    </section>
  );
}

function RemoveForm() {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'slow' | 'error'>('idle');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState('sending');
    const r = await removeFromWaitlist(email.trim());
    setState(r === 'ok' ? 'done' : r === 'slow' ? 'slow' : 'error');
  };
  if (state === 'done') {
    return <p className="rounded-md border border-border bg-card p-3 text-sm text-foreground">If that address was on the list, it has been deleted.</p>;
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-2 sm:flex-row">
      <Input
        type="email"
        required
        maxLength={254}
        autoComplete="email"
        placeholder="you@example.com"
        aria-label="Email address to remove"
        value={email}
        onChange={e => setEmail(e.target.value)}
        className="sm:max-w-xs"
      />
      <Button type="submit" variant="secondary" disabled={state === 'sending'}>
        {state === 'sending' && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        Delete my email
      </Button>
      {state === 'slow' && <p className="text-sm text-loss sm:self-center">Too many tries. Wait a few minutes.</p>}
      {state === 'error' && <p className="text-sm text-loss sm:self-center">That didn’t work. Try again.</p>}
    </form>
  );
}

const Privacy = () => {
  useEffect(() => {
    const title = document.title;
    document.title = 'Privacy | HyperTrader';
    return () => {
      document.title = title;
    };
  }, []);

  return (
    <div className="min-h-screen bg-background grid-bg">
      <Header />
      <main className="container mx-auto max-w-2xl space-y-8 px-4 py-10">
        <div className="space-y-2">
          <h1 className="text-2xl font-bold text-foreground sm:text-3xl">Privacy</h1>
          <p className="text-sm text-muted-foreground">Last updated {UPDATED}</p>
        </div>

        <Section title="Page statistics">
          <p>
            To see how the site is used, we record which page you opened, your country, whether you’re on a phone, tablet or computer, the site
            that sent you and any campaign tag in the link, how long the page was open and how far you scrolled. On the bots page we also note
            which bot type you filtered to and which bots’ daily results you looked at.
          </p>
          <p>
            We don’t use cookies for this and we don’t store your IP address. To count visitors, we keep a code made from your IP address and
            browser together with a random value that changes every day and is deleted after two days, so a visit can’t be linked to you or to
            your visits on other days. Cloudflare Web Analytics also counts visits without cookies.
          </p>
        </Section>

        <Section title="Bots waitlist">
          <p>
            If you join the waitlist, we keep your email address, the bots you ticked, the wording you agreed to and when, and your country.
            We use it only to email you about the bots: when one finishes its 90 days on paper and becomes available. We don’t sell or share it.
          </p>
          <p>
            Every email has an unsubscribe link. To delete your address completely, enter it here. If the bots never become available, we
            delete the list.
          </p>
          <RemoveForm />
        </Section>

        <Section title="The tracker">
          <p>
            Wallet addresses and trades shown in the tracker are public Hyperliquid data. The tracker may keep a copy of an address’s public
            trade history so older trades can still be shown.
          </p>
        </Section>

        <Section title="Where it’s kept">
          <p>
            Page statistics and the waitlist are stored with Cloudflare, which runs this site’s network and servers. The site’s code is open
            source, so you can check what it sends.
          </p>
        </Section>
      </main>

      <footer className="border-t border-border mt-12 py-6">
        <div className="container mx-auto px-4 text-center">
          <p className="text-xs text-muted-foreground">
            <span className="font-medium text-foreground">HyperTrader</span>
            <OpenSourceLinks />
          </p>
        </div>
      </footer>
    </div>
  );
};

export default Privacy;
