import { useState, type FormEvent } from 'react';
import { Loader2, ShieldCheck, Users } from 'lucide-react';
import { activateMemberReferral } from '@/lib/independentApi';

type Props = { onActivated: () => void };

export function UplineRequired({ onActivated }: Props) {
  const [code, setCode] = useState(() => {\n    try { return window.localStorage.getItem('supertech-referral-code') || ''; }\n    catch { return ''; }\n  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const referralCode = code.trim().toLowerCase();
    if (!/^[a-f0-9]{36}$/.test(referralCode)) {
      setError('Enter the 36-character referral code shared by your inviter.');
      return;
    }
    setBusy(true); setError('');
    try {
      const result = await activateMemberReferral(referralCode);
      if (!result.assigned) throw new Error('The referral code could not be assigned. Check it with the person who invited you.');
      window.localStorage.removeItem('supertech-referral-code');
      onActivated();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'We could not verify this referral code.');
    } finally { setBusy(false); }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas px-4 py-10 text-ink">
      <section className="w-full max-w-md rounded-2xl border border-line/15 bg-surface/[.04] p-6 shadow-2xl">
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-accent/20 bg-accent/[.08]"><Users className="h-6 w-6 text-accent" /></div>
        <p className="text-xs font-semibold uppercase tracking-[.18em] text-accent">Member onboarding</p>
        <h1 className="mt-2 text-2xl font-semibold">Connect your inviter</h1>
        <p className="mt-2 text-sm leading-6 text-ink-2">Every member belongs to a verified company team. Enter the referral code shared by the person who invited you. Your sponsor and team will then be recorded securely.</p>
        {error && <p role="alert" className="mt-4 rounded-xl border border-down/25 bg-down/10 p-3 text-sm text-down">{error}</p>}
        <form onSubmit={submit} className="mt-5 space-y-3">
          <label htmlFor="member-upline-code" className="block text-xs font-semibold text-ink-2">36-character referral code</label>
          <input id="member-upline-code" value={code} onChange={event => setCode(event.target.value)} autoComplete="off" spellCheck={false} maxLength={36} placeholder="Paste your referral code" disabled={busy} className="w-full rounded-xl border border-line/20 bg-canvas px-3 py-3 font-mono text-sm text-ink outline-none focus:border-accent/60 disabled:opacity-60" />
          <button type="submit" disabled={busy || !code.trim()} className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 py-3 text-sm font-bold text-canvas disabled:opacity-50">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />} Verify and continue
          </button>
        </form>
        <p className="mt-4 text-xs leading-5 text-ink-3">If you were introduced directly by the company, ask the Company account to assign your team. You cannot choose or change your sponsor after activation.</p>
      </section>
    </main>
  );
}
