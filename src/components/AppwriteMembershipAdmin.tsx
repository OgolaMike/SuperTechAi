import { useCallback, useEffect, useState } from 'react';
import { Loader2, RefreshCw, UserCheck, UserX, ShieldAlert, Network, Copy, ShieldCheck, XCircle } from 'lucide-react';
import { getAdminMembers, setAdminMemberStatus, provisionCompanyOwner, getAdminPaymentOrders, reviewAdminPaymentOrder, type AdminMember, type AdminMembershipPaymentOrder } from '@/lib/independentApi';

export function AppwriteMembershipAdmin() {
  const [members, setMembers] = useState<AdminMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [ownerCode, setOwnerCode] = useState<string | null>(null);
  const [paymentOrders, setPaymentOrders] = useState<AdminMembershipPaymentOrder[]>([]);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [paymentBusy, setPaymentBusy] = useState<string | null>(null);
  const [reviewReason, setReviewReason] = useState('');
  const [paymentFilter, setPaymentFilter] = useState<'pending' | 'all' | 'verified' | 'rejected'>('pending');

  const refresh = useCallback(async () => {
    setLoading(true); setError(null);
    try { const result = await getAdminMembers(); setMembers(result.members); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not load member accounts.'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const update = async (member: AdminMember, status: 'approved' | 'pending' | 'suspended') => {
    setBusy(member.id); setError(null); setNotice(null);
    try {
      await setAdminMemberStatus(member.id, status);
      setNotice(status === 'approved' && member.status === 'suspended'
        ? `Access restored for @${member.username || "username not set"}.`
        : `@${member.username || "username not set"} updated: ${status}.`);
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'Membership update failed.'); }
    finally { setBusy(null); }
  };


  const createOwner = async (member: AdminMember) => {
    setBusy(member.id); setError(null); setNotice(null); setOwnerCode(null);
    try {
      const result = await provisionCompanyOwner(member.id);
      setOwnerCode(result.referralCode);
      setNotice(`Team owner created for @${member.username || "username not set"}. Share the referral code with them securely.`);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not create the team owner. Only the Genesis Company account can do this.'); }
    finally { setBusy(null); }
  };

  const refreshPayments = useCallback(async () => {
    setPaymentError(null);
    try { const result = await getAdminPaymentOrders(); setPaymentOrders(result.orders); }
    catch (e) { setPaymentError(e instanceof Error ? e.message : 'Could not load payment submissions.'); }
  }, []);

  useEffect(() => { void refreshPayments(); }, [refreshPayments]);

  const reviewPayment = async (order: AdminMembershipPaymentOrder, action: 'verify' | 'reject') => {
    setPaymentBusy(order.id); setError(null); setNotice(null);
    try {
      const result = await reviewAdminPaymentOrder(order.id, action, reviewReason);
      setNotice(result.message);
      setReviewReason('');
      await refreshPayments();
    } catch (e) { setPaymentError(e instanceof Error ? e.message : 'Payment review failed.'); }
    finally { setPaymentBusy(null); }
  };

  const pending = members.filter(m => m.status === 'pending').length;
  return <section className="mt-8 flex flex-col gap-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><p className="text-xs font-semibold uppercase tracking-[.18em] text-cyan-300">Secure administration</p><h2 className="mt-1 text-xl font-semibold text-ink">Membership approvals</h2><p className="mt-1 text-sm text-ink-2">{pending} pending · {members.length} accounts listed</p></div>
      <button onClick={() => void refresh()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-line/15 px-4 py-2 text-sm text-ink disabled:opacity-50"><RefreshCw className={loading ? 'h-4 w-4 animate-spin' : 'h-4 w-4'}/>Refresh</button>
    </div>
    {error && <p role="alert" className="rounded-xl border border-down/30 bg-down/10 p-3 text-sm text-down">{error}</p>}
    {notice && <p role="status" className="rounded-xl border border-up/30 bg-up/10 p-3 text-sm text-up">{notice}</p>}
    {ownerCode && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/20 bg-accent/[.05] p-3"><div><p className="text-xs font-semibold text-ink">New owner referral code</p><p className="mt-1 break-all font-mono text-sm text-ink-2">{ownerCode}</p></div><button type="button" onClick={() => void navigator.clipboard.writeText(ownerCode)} className="inline-flex items-center gap-2 rounded-lg border border-line/20 px-3 py-2 text-xs font-semibold text-ink-2"><Copy className="h-3.5 w-3.5"/>Copy code</button></div>}
    {loading && !members.length ? <div className="flex items-center justify-center gap-2 p-8 text-sm text-ink-2"><Loader2 className="h-4 w-4 animate-spin"/>Loading accounts</div> : members.map(member => <article key={member.id} className="rounded-xl border border-line/15 bg-surface/[.035] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><p className="break-all text-sm font-semibold text-ink">@{member.username || "username not set"}</p><p className="mt-1 break-all text-xs text-ink-3">{member.email} · {member.emailConfirmed ? 'Email verified' : 'Email not verified'} · {member.isAdmin ? 'Administrator' : 'Member'}</p></div><span className="rounded-full border border-line/15 px-3 py-1 text-xs font-semibold capitalize text-ink-2">{member.status}</span></div>
      {!member.isAdmin && <div className="mt-3 flex flex-wrap gap-2">
        <button disabled={busy !== null || !member.emailConfirmed || member.status === 'approved'} onClick={() => void update(member,'approved')} className="inline-flex items-center gap-1 rounded-full bg-up/10 px-3 py-2 text-xs font-semibold text-up disabled:opacity-40"><UserCheck className="h-3.5 w-3.5"/>{member.status === 'suspended' ? 'Restore access' : member.status === 'approved' ? 'Approved' : 'Approve'}</button>
        <button disabled={busy !== null} onClick={() => void update(member,'pending')} className="inline-flex items-center gap-1 rounded-full border border-line/15 px-3 py-2 text-xs font-semibold text-ink-2 disabled:opacity-40"><UserX className="h-3.5 w-3.5"/>Set pending</button>
        <button disabled={busy !== null} onClick={() => void update(member,'suspended')} className="inline-flex items-center gap-1 rounded-full border border-down/20 px-3 py-2 text-xs font-semibold text-down disabled:opacity-40"><ShieldAlert className="h-3.5 w-3.5"/>Suspend</button>
        <button disabled={busy !== null || !member.emailConfirmed || member.status !== 'approved'} onClick={() => void createOwner(member)} className="inline-flex items-center gap-1 rounded-full border border-accent/20 px-3 py-2 text-xs font-semibold text-accent disabled:opacity-40"><Network className="h-3.5 w-3.5"/>Create team</button>
      </div>}
    </article>)}
    {!loading && !members.length && !error && <p className="rounded-xl border border-line/15 p-8 text-center text-sm text-ink-2">No Appwrite accounts found.</p>}
    <section className="mt-6 space-y-3 rounded-2xl border border-line/15 bg-surface/[.025] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><p className="text-xs font-semibold uppercase tracking-[.16em] text-cyan-300">USDT · TRON / TRC20</p><h3 className="mt-1 text-lg font-semibold text-ink">Membership payment review</h3><p className="mt-1 text-xs text-ink-3">{paymentOrders.filter(order => order.status === 'submitted').length} awaiting verification · {paymentOrders.length} records</p></div>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Filter payment submissions" value={paymentFilter} onChange={e => setPaymentFilter(e.target.value as 'pending' | 'all' | 'verified' | 'rejected')} className="rounded-xl border border-line/15 bg-canvas px-3 py-2 text-xs text-ink-2">
            <option value="pending">Awaiting review</option><option value="all">All payments</option><option value="verified">Verified</option><option value="rejected">Rejected</option>
          </select>
          <button type="button" onClick={() => void refreshPayments()} className="inline-flex items-center gap-2 rounded-xl border border-line/15 px-3 py-2 text-xs text-ink-2"><RefreshCw className="h-3.5 w-3.5"/>Refresh payments</button>
        </div>
      </div>
      {paymentError && <p role="alert" className="rounded-xl border border-down/20 p-3 text-xs text-down">{paymentError === "trongrid_api_key_not_configured" ? "On-chain verification is not configured yet. The company must add the TRONGRID_API_KEY secret to the Cloudflare Worker." : paymentError}</p>}
      {paymentOrders.filter(order => paymentFilter === 'all' || (paymentFilter === 'pending' ? order.status === 'submitted' : order.status === paymentFilter)).map(order => <article key={order.id} className="space-y-3 rounded-xl border border-line/15 bg-canvas/50 p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-sm font-semibold text-ink">{order.packageCode === 'automation_500' ? 'Automation package' : 'Standard package'} · {order.amount} USDT</p><p className="mt-1 break-all text-[11px] text-ink-3">Member ID: {order.userId}</p></div><span className="rounded-full border border-line/15 px-2.5 py-1 text-[11px] capitalize text-ink-2">{order.status.replace(/_/g, ' ')}</span></div>
        <div><p className="text-[10px] font-semibold uppercase tracking-wide text-ink-3">Transaction hash</p><p className="mt-1 break-all font-mono text-[11px] text-ink-2">{order.transactionHash}</p></div>
        <div><p className="text-[10px] font-semibold uppercase tracking-wide text-ink-3">Receiving wallet snapshot</p><p className="mt-1 break-all font-mono text-[11px] text-ink-2">{order.receivingAddress}</p></div>
        <p className="text-[11px] text-ink-3">Submitted {new Date(order.createdAt).toLocaleString()}{order.verifiedFromAddress ? ` · From ${order.verifiedFromAddress}` : ''}{order.reviewedAt ? ` · Reviewed ${new Date(order.reviewedAt).toLocaleString()}` : ''}</p>
        {order.reviewReason && <p className="rounded-lg bg-surface/[.05] p-2 text-xs text-ink-2">{order.reviewReason}</p>}
        {order.status === 'submitted' && <div className="space-y-2">
          <input value={reviewReason} onChange={e => setReviewReason(e.target.value)} placeholder="Reason required only when rejecting" maxLength={500} className="w-full rounded-lg border border-line/15 bg-canvas px-3 py-2 text-xs text-ink outline-none focus:border-accent/50"/>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={paymentBusy !== null} onClick={() => void reviewPayment(order, 'verify')} className="inline-flex items-center gap-1.5 rounded-full bg-up/10 px-3 py-2 text-xs font-semibold text-up disabled:opacity-40"><ShieldCheck className="h-3.5 w-3.5"/>{paymentBusy === order.id ? 'Checking chain…' : 'Verify on TRON'}</button>
            <button type="button" disabled={paymentBusy !== null || reviewReason.trim().length < 5} onClick={() => void reviewPayment(order, 'reject')} className="inline-flex items-center gap-1.5 rounded-full border border-down/20 px-3 py-2 text-xs font-semibold text-down disabled:opacity-40"><XCircle className="h-3.5 w-3.5"/>Reject with reason</button>
          </div>
        </div>}
      </article>)}
      {!paymentOrders.filter(order => paymentFilter === 'all' || (paymentFilter === 'pending' ? order.status === 'submitted' : order.status === paymentFilter)).length && !paymentError && <p className="rounded-xl border border-line/15 p-5 text-center text-xs text-ink-3">{paymentOrders.length ? 'No payments match this filter.' : 'No payment submissions received yet.'}</p>}
      <p className="text-[11px] leading-5 text-ink-3">Verification checks a confirmed transfer against the official USDT TRC20 contract, exact amount, transaction hash and wallet snapshot. A verified payment is not yet an activated membership; activation and commission allocation remain separate.</p>
    </section>
    <p className="text-xs leading-5 text-ink-3">Approval and team-owner provisioning are performed by the secured Appwrite Worker. Only the Genesis Company account can create a team owner. Email-unverified accounts cannot be approved or provisioned.</p>
  </section>;
}
