import { useCallback, useEffect, useMemo, useState } from 'react';
import { getMemberNetwork, type MemberNetwork } from '@/lib/independentApi';
import { RefreshCw, Users, Network } from 'lucide-react';

export function AppwriteNetworkPanel() {
  const [network, setNetwork] = useState<MemberNetwork | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setNetwork(await getMemberNetwork()); }
    catch (e) { setError(e instanceof Error ? e.message : 'Your network could not be loaded.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const levels = useMemo(() => {
    const allRows = network?.members ?? [];
    const rows = allRows.filter(row => row.role !== 'owner');
    const byId = new Map(allRows.map(row => [row.memberId, row]));
    const depth = (id: string, seen = new Set<string>()): number => {
      if (seen.has(id)) return 0;
      seen.add(id);
      const row = byId.get(id);
      if (!row) return 1;
      if (row.role === 'owner') return 0;
      if (row.sponsorId === network?.teamOwnerId) return 1;
      return 1 + depth(row.sponsorId, seen);
    };
    return Array.from({ length: 5 }, (_, i) => ({
      level: i + 1,
      members: rows.filter(row => depth(row.memberId) === i + 1),
    }));
  }, [network]);

  return <section className="mt-8 space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><p className="text-xs font-semibold uppercase tracking-[.2em] text-accent">Your team</p><h2 className="mt-1 text-2xl font-semibold text-ink">Main Network</h2><p className="mt-1 text-sm text-ink-2">Your sponsor structure and the members connected to your company team.</p></div>
      <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-line/15 px-3 py-2 text-sm text-ink-2"><RefreshCw className={loading ? 'h-4 w-4 animate-spin' : 'h-4 w-4'}/>Refresh</button>
    </div>
    {error && <p role="alert" className="rounded-xl border border-down/25 bg-down/5 p-3 text-sm text-down">{error}</p>}
    <div className="grid gap-3 sm:grid-cols-3">
      <article className="rounded-2xl border border-line/15 bg-surface/[.035] p-4"><Users className="h-4 w-4 text-accent"/><p className="mt-2 text-2xl font-semibold text-ink">{network?.directCount ?? '—'}</p><p className="text-xs text-ink-3">Direct referrals</p></article>
      <article className="rounded-2xl border border-line/15 bg-surface/[.035] p-4"><Network className="h-4 w-4 text-accent"/><p className="mt-2 text-2xl font-semibold text-ink">{network?.teamCount ?? '—'}</p><p className="text-xs text-ink-3">Team members</p></article>
      <article className="rounded-2xl border border-line/15 bg-surface/[.035] p-4"><Users className="h-4 w-4 text-accent"/><p className="mt-2 text-2xl font-semibold text-ink">{network ? network.members.filter(m => m.role === 'owner').length : '—'}</p><p className="text-xs text-ink-3">Team owners</p></article>
    </div>
    {loading && <p className="py-6 text-center text-sm text-ink-2">Loading your network…</p>}
    {!loading && network && levels.map(group => <article key={group.level} className="rounded-2xl border border-line/15 bg-surface/[.025] p-4">
      <div className="flex items-center justify-between gap-3"><h3 className="text-sm font-semibold text-ink">Level {group.level}</h3><span className="text-xs text-ink-3">{group.members.length} members</span></div>
      {group.members.length ? <div className="mt-3 grid gap-2 sm:grid-cols-2">{group.members.map(member => <div key={member.memberId} className="rounded-xl border border-line/10 bg-surface/[.035] p-3"><p className="text-sm font-semibold text-ink">{member.name || member.email || 'Account'}</p><p className="mt-1 text-[11px] capitalize text-ink-3">{member.role === 'owner' ? 'Company owner' : 'Team member'} · Joined {new Date(member.joinedAt).toLocaleDateString()}</p></div>)}</div> : <p className="mt-2 text-xs text-ink-3">No members at this level yet.</p>}
    </article>)}
    {!loading && !network && !error && <p className="rounded-xl border border-line/15 p-5 text-sm text-ink-2">Your company team has not been assigned yet.</p>}
  </section>;
}
