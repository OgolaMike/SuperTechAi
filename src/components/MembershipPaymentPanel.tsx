import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Loader2, RefreshCw, ShieldCheck } from 'lucide-react';
import { getCompanyPaymentAddress, getMembershipPaymentOrders, submitMembershipPayment, type MembershipPaymentOrder } from '@/lib/independentApi';

export function MembershipPaymentPanel() {
  const [wallet, setWallet] = useState<string | null>(null);
  const [orders, setOrders] = useState<MembershipPaymentOrder[]>([]);
  const [packageCode, setPackageCode] = useState<'standard_300' | 'automation_500'>('standard_300');
  const [hash, setHash] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [address, history] = await Promise.all([getCompanyPaymentAddress(), getMembershipPaymentOrders()]);
      setWallet(address.configured ? address.receivingAddress : null);
      setOrders(history.orders);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Membership payment details could not be loaded.');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const copyWallet = async () => {
    if (!wallet) return;
    try { await navigator.clipboard.writeText(wallet); setCopied(true); setNotice('Company wallet address copied.'); }
    catch { setError('Copy is unavailable in this browser. Select and copy the address manually.'); }
  };

  const submit = async () => {
    const normalized = hash.trim().toLowerCase();
    if (!/^[a-f0-9]{64}$/.test(normalized)) { setError('Enter the 64-character TRON transaction hash.'); return; }
    setSubmitting(true); setError(''); setNotice('');
    try {
      const result = await submitMembershipPayment(packageCode, normalized);
      setHash('');
      setNotice(result.message);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Payment reference could not be submitted.');
    } finally { setSubmitting(false); }
  };

  return <section className="mt-8 space-y-5">
    <div><p className="text-xs font-semibold uppercase tracking-[.18em] text-accent">Membership</p><h2 className="mt-1 text-2xl font-semibold text-ink">Choose your membership</h2><p className="mt-2 text-sm leading-6 text-ink-2">Pay using USDT on the TRON network (TRC20), then submit the transaction hash for company verification.</p></div>
    <div className="grid gap-3 sm:grid-cols-2">
      <button type="button" onClick={() => setPackageCode('standard_300')} className={`rounded-2xl border p-4 text-left ${packageCode === 'standard_300' ? 'border-accent/50 bg-accent/[.07]' : 'border-line/15 bg-surface/[.025]'}`}>
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-3">Standard</p><p className="mt-1 text-2xl font-semibold text-ink">300 USDT</p><p className="mt-2 text-xs text-ink-2">Membership access · Automation not included</p>
      </button>
      <button type="button" onClick={() => setPackageCode('automation_500')} className={`rounded-2xl border p-4 text-left ${packageCode === 'automation_500' ? 'border-accent/50 bg-accent/[.07]' : 'border-line/15 bg-surface/[.025]'}`}>
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-3">Automation</p><p className="mt-1 text-2xl font-semibold text-ink">500 USDT</p><p className="mt-2 text-xs text-ink-2">Membership access + automation package</p>
      </button>
    </div>
    <article className="rounded-2xl border border-line/15 bg-surface/[.035] p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-semibold text-ink">Official company receiving wallet</h3><button type="button" onClick={() => void refresh()} disabled={loading} className="rounded-lg p-2 text-ink-2"><RefreshCw className={loading ? 'h-4 w-4 animate-spin' : 'h-4 w-4'}/></button></div>
      {loading ? <p className="mt-3 text-sm text-ink-2">Loading payment details…</p> : wallet ? <>
        <p className="mt-3 break-all rounded-xl border border-line/10 bg-canvas p-3 font-mono text-xs leading-5 text-ink">{wallet}</p>
        <button type="button" onClick={() => void copyWallet()} className="mt-3 inline-flex items-center gap-2 rounded-xl border border-line/15 px-3 py-2 text-xs font-semibold text-ink">{copied ? <Check className="h-4 w-4"/> : <Copy className="h-4 w-4"/>}{copied ? 'Copied' : 'Copy wallet address'}</button>
      </> : <p className="mt-3 rounded-xl border border-amber-400/20 bg-amber-400/[.05] p-3 text-sm text-ink-2">The company has not configured its official receiving wallet yet. Payment submission is unavailable until it is set.</p>}
    </article>
    <article className="rounded-2xl border border-line/15 bg-surface/[.035] p-4 sm:p-5">
      <h3 className="text-sm font-semibold text-ink">Submit transaction reference</h3>
      <p className="mt-1 text-xs leading-5 text-ink-3">Only submit after sending the exact package amount to the official wallet above. Confirm TRON / TRC20 before sending.</p>
      <label className="mt-4 block text-xs font-semibold text-ink-2" htmlFor="membership-transaction-hash">TRON transaction hash</label>
      <input id="membership-transaction-hash" value={hash} onChange={e => setHash(e.target.value)} maxLength={64} spellCheck={false} autoComplete="off" placeholder="Paste the 64-character transaction hash" className="mt-2 w-full rounded-xl border border-line/15 bg-canvas px-3 py-3 font-mono text-xs text-ink outline-none focus:border-accent/50"/>
      <button type="button" onClick={() => void submit()} disabled={!wallet || submitting || !hash.trim()} className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 py-3 text-sm font-bold text-canvas disabled:opacity-40">{submitting ? <Loader2 className="h-4 w-4 animate-spin"/> : <ShieldCheck className="h-4 w-4"/>}Submit for company verification</button>
      {error && <p role="alert" className="mt-3 rounded-xl border border-down/20 p-3 text-xs text-down">{error}</p>}
      {notice && <p role="status" className="mt-3 rounded-xl border border-up/20 p-3 text-xs text-up">{notice}</p>}
    </article>
    <div><div className="flex items-center justify-between"><h3 className="text-base font-semibold text-ink">Payment submissions</h3><span className="text-xs text-ink-3">{orders.length} records</span></div>
      {orders.length ? <div className="mt-3 space-y-2">{orders.map(order => <article key={order.id} className="rounded-xl border border-line/15 p-4"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-semibold text-ink">{order.packageCode === 'automation_500' ? 'Automation package' : 'Standard package'} · {order.amount} USDT</p><span className="rounded-full border border-line/15 px-2.5 py-1 text-[11px] capitalize text-ink-2">{order.status.replace(/_/g, ' ')}</span></div><p className="mt-2 break-all font-mono text-[11px] text-ink-3">{order.transactionHash}</p><p className="mt-2 text-[11px] text-ink-3">{new Date(order.createdAt).toLocaleString()} · TRON / TRC20</p></article>)}</div> : !loading && <p className="mt-3 rounded-xl border border-line/15 p-4 text-sm text-ink-3">No payment references submitted yet.</p>}
    </div>
    <p className="text-xs leading-5 text-ink-3">Submitting a hash does not confirm payment, activate membership, enable automation, or release commissions. The company must independently verify the transaction on TRON before taking those steps.</p>
  </section>;
}
