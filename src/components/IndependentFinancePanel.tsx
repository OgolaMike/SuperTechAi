import { useEffect, useMemo, useState } from 'react';
import { getIndependentFinancialLedger, getIndependentCommissions, type IndependentLedgerEntry, type IndependentCommission } from '@/lib/independentApi';

const CATEGORIES = [
  { key: 'direct', label: 'Direct Referrals', description: 'Earnings from your personally referred members' },
  { key: 'infinity', label: 'Infinity Bonus', description: 'Earnings recorded under the Infinity structure' },
  { key: 'unilevel', label: 'Unilevel Bonus', description: 'Earnings recorded across your Unilevel levels' },
  { key: 'just4you', label: 'Just 4 You', description: 'Your Just 4 You weekly bonus earnings' },
] as const;

type CategoryKey = typeof CATEGORIES[number]['key'];

function categoryFor(type: string): CategoryKey | null {
  const normalized = type.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (normalized.includes('just4you') || normalized.includes('lucky') || normalized.includes('weeklybonus')) return 'just4you';
  if (normalized.includes('infinity')) return 'infinity';
  if (normalized.includes('unilevel')) return 'unilevel';
  if (normalized.includes('direct') || normalized === 'referral' || normalized.includes('directreferral')) return 'direct';
  return null;
}

function isExcluded(status: string) {
  return ['rejected', 'cancelled', 'canceled', 'void', 'reversed'].includes(status.toLowerCase());
}
function isPaid(status: string) {
  return ['paid', 'released', 'completed', 'confirmed'].includes(status.toLowerCase());
}
function formatType(type: string) {
  return type.replace(/_/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase());
}

export function IndependentFinancePanel() {
  const [entries, setEntries] = useState<IndependentLedgerEntry[]>([]);
  const [commissions, setCommissions] = useState<IndependentCommission[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const balance = useMemo(
    () => entries.reduce((total, entry) => total + (entry.direction === 'credit' ? entry.amount : -entry.amount), 0),
    [entries],
  );
  const earnings = useMemo(() => {
    const totals = Object.fromEntries(CATEGORIES.map(category => [category.key, { total: 0, paid: 0, pending: 0, count: 0 }])) as Record<CategoryKey, { total: number; paid: number; pending: number; count: number }>;
    let other = 0;
    for (const item of commissions) {
      if (isExcluded(item.status)) continue;
      const key = categoryFor(item.type);
      const amount = Number.isFinite(item.amount) ? item.amount : 0;
      if (!key) { other += amount; continue; }
      totals[key].total += amount;
      totals[key].count += 1;
      if (isPaid(item.status)) totals[key].paid += amount;
      else totals[key].pending += amount;
    }
    return { totals, other, total: Object.values(totals).reduce((sum, item) => sum + item.total, 0) + other };
  }, [commissions]);

  useEffect(() => {
    let active = true;
    void Promise.all([getIndependentFinancialLedger(), getIndependentCommissions()])
      .then(([ledger, earned]) => {
        if (active) { setEntries(ledger.entries); setCommissions(earned.commissions); }
      })
      .catch(e => { if (active) setError(e instanceof Error ? e.message : 'Financial records are unavailable.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  return <section className="mt-8 space-y-5">
    <div>
      <p className="text-xs font-bold uppercase tracking-[.18em] text-accent">Your account</p>
      <h2 className="mt-1 text-2xl font-semibold text-ink">Earnings Overview</h2>
      <p className="mt-2 text-sm text-ink-2">See what has been recorded under each of your four earning categories.</p>
    </div>
    <div className="rounded-xl border border-warn/20 bg-warn/[.04] p-3 text-xs leading-relaxed text-ink-2">
      <span className="font-semibold text-ink">Posting status:</span> This page shows only company-posted ledger and commission records. Automatic commission payouts and withdrawals are not enabled yet.
    </div>
    <article className="rounded-2xl border border-accent/20 bg-accent/[.04] p-5">
      <p className="text-xs text-ink-3">Total recorded earnings</p>
      <p className="mt-1 text-3xl font-semibold tabular-nums text-ink">{earnings.total.toFixed(2)} USDT</p>
      <p className="mt-1 text-xs text-ink-3">Based on commission records, excluding rejected or reversed entries.</p>
    </article>
    <div className="grid gap-3 sm:grid-cols-2">
      {CATEGORIES.map(category => {
        const value = earnings.totals[category.key];
        return <article key={category.key} className="rounded-2xl border border-line/15 bg-surface/[.035] p-4">
          <p className="text-sm font-semibold text-ink">{category.label}</p>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-ink">{value.total.toFixed(2)} <span className="text-sm font-medium text-ink-3">USDT</span></p>
          <p className="mt-1 text-xs text-ink-3">{category.description}</p>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-line/10 pt-3 text-[11px]">
            <span className="text-ink-2">Paid: <strong className="tabular-nums text-ink">{value.paid.toFixed(2)}</strong></span>
            <span className="text-ink-2">Pending: <strong className="tabular-nums text-ink">{value.pending.toFixed(2)}</strong></span>
            <span className="text-ink-3">{value.count} records</span>
          </div>
        </article>;
      })}
    </div>
    {earnings.other > 0 && <p className="rounded-xl border border-line/15 p-3 text-xs text-ink-2">Other recorded commission types: {earnings.other.toFixed(2)} USDT. They are not included in the four category cards.</p>}
    {error && <p role="alert" className="rounded-xl border border-down/20 p-3 text-sm text-down">{error}</p>}
    {loading && <p className="text-sm text-ink-2">Loading your records…</p>}
    <div className="space-y-3 pt-2">
      <div>
        <p className="text-xs font-bold uppercase tracking-[.18em] text-accent">Account activity</p>
        <h3 className="mt-1 text-lg font-semibold text-ink">Financial Ledger</h3>
        <p className="mt-1 text-sm text-ink-2">Your posted credits and debits.</p>
      </div>
      <article className="rounded-2xl border border-line/15 bg-surface/[.035] p-4">
        <p className="text-xs text-ink-3">Ledger balance</p>
        <p className="mt-1 text-2xl font-semibold tabular-nums text-ink">{balance.toFixed(2)} USDT</p>
        <p className="mt-1 text-xs text-ink-3">Posted credits minus posted debits.</p>
      </article>
      {entries.map((entry, index) => <article key={entry.id || entry.referenceId + index} className="flex flex-wrap justify-between gap-3 rounded-xl border border-line/15 p-4">
        <div><p className="text-sm font-semibold text-ink">{formatType(entry.type)} · {entry.direction}</p><p className="mt-1 text-xs text-ink-3">{new Date(entry.createdAt).toLocaleString()}</p></div>
        <p className="text-sm font-semibold tabular-nums text-ink">{entry.amount.toFixed(2)} {entry.currency}</p>
      </article>)}
      {!loading && !error && entries.length === 0 && <p className="rounded-xl border border-line/15 p-5 text-sm text-ink-2">No confirmed financial entries yet.</p>}
    </div>
    <div className="space-y-3 pt-2">
      <div><h3 className="text-lg font-semibold text-ink">Commission History</h3><p className="mt-1 text-sm text-ink-2">Each item shows its earning category, level and processing status.</p></div>
      {commissions.map(item => <article key={item.id} className="flex flex-wrap justify-between gap-3 rounded-xl border border-line/15 p-4">
        <div><p className="text-sm font-semibold text-ink">{CATEGORIES.find(category => category.key === categoryFor(item.type))?.label || formatType(item.type)}{item.level ? ` · Level ${item.level}` : ''}</p><p className="mt-1 text-xs capitalize text-ink-3">{new Date(item.createdAt).toLocaleString()} · {item.status}</p></div>
        <p className="text-sm font-semibold tabular-nums text-ink">{item.amount.toFixed(2)} {item.currency}</p>
      </article>)}
      {!loading && !error && commissions.length === 0 && <p className="rounded-xl border border-line/15 p-5 text-sm text-ink-2">No referral commissions have been recorded yet. Your category totals will update when the company posts commission records.</p>}
    </div>
  </section>;
}
