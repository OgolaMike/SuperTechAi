import { useCallback, useEffect, useMemo, useState } from 'react';
import { getMemberNetwork, getMemberReferralProfile, type MemberNetwork, type MemberReferralProfile } from '@/lib/independentApi';
import { RefreshCw, Users, Network, Copy, Share2, Link2 } from 'lucide-react';

export function AppwriteNetworkPanel() {
  const [network, setNetwork] = useState<MemberNetwork | null>(null);
  const [referral, setReferral] = useState<MemberReferralProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError(''); setNotice('');
    try {
      const profile = await getMemberReferralProfile();
      setReferral(profile);
      if (profile.assigned) setNetwork(await getMemberNetwork());
      else setNetwork(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Your business network could not be loaded.');
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const copyLink = async () => {
    if (!referral?.referralLink) return;
    try {
      await navigator.clipboard.writeText(referral.referralLink);
      setNotice('Your referral link has been copied.');
    } catch { setError('Could not copy the link. Please select and copy it manually.'); }
  };
  const shareLink = async () => {
    if (!referral?.referralLink) return;
    if (navigator.share) {
      try { await navigator.share({ title: 'Join me on SuperTech AI', text: 'Be part of the AI revolution.', url: referral.referralLink }); }
      catch (e) { if (e instanceof Error && e.name !== 'AbortError') setError('Sharing was not completed. You can copy the link instead.'); }
    } else await copyLink();
  };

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
    return Array.from({ length: 5 }, (_, i) => ({ level: i + 1, members: rows.filter(row => depth(row.memberId) === i + 1) }));
  }, [network]);

  return <section className="mt-8 space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><p className="text-xs font-semibold uppercase tracking-[.2em] text-accent">Your business</p><h2 className="mt-1 text-2xl font-semibold text-ink">Referrals & Network</h2><p className="mt-1 text-sm text-ink-2">Share your personal link and follow your team growth.</p></div>
      <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-line/15 px-3 py-2 text-sm text-ink-2"><RefreshCw className={loading ? 'h-4 w-4 animate-spin' : 'h-4 w-4'}/>Refresh</button>
    </div>
    {error && <p role="alert" className="rounded-xl border border-down/25 bg-down/5 p-3 text-sm text-down">{error}</p>}
    {notice && <p role="status" className="rounded-xl border border-up/25 bg-up/5 p-3 text-sm text-up">{notice}</p>}
    <article className="rounded-2xl border border-accent/25 bg-accent/[.045] p-5">
      <div className="flex items-center gap-2 text-accent"><Link2 className="h-4 w-4"/><p className="text-xs font-bold uppercase tracking-[.16em]">Your personal referral link</p></div>
      {loading ? <p className="mt-3 text-sm text-ink-2">Loading your referral details…</p> : referral?.assigned && referral.referralLink ? <>
        <p className="mt-3 break-all rounded-xl border border-line/15 bg-canvas/50 p-3 text-sm text-ink">{referral.referralLink}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => void copyLink()} className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-canvas"><Copy className="h-4 w-4"/>Copy link</button>
          <button type="button" onClick={() => void shareLink()} className="inline-flex items-center gap-2 rounded-xl border border-line/20 px-4 py-2.5 text-sm font-semibold text-ink"><Share2 className="h-4 w-4"/>Share</button>
        </div>
        <p className="mt-3 text-xs text-ink-3">New members who register through this link can be connected to your referral structure. A referral registration is not proof of a paid membership.</p>
      </> : <p className="mt-3 text-sm leading-relaxed text-ink-2">Your referral position has not been assigned yet. The company team must connect your account to an authorized sponsor before your personal link becomes available.</p>}
    </article>
    {network && <>
      <div className="grid gap-3 sm:grid-cols-3">
        <article className="rounded-2xl border border-line/15 bg-surface/[.035] p-4"><Users className="h-4 w-4 text-accent"/><p className="mt-2 text-2xl font-semibold text-ink">{network.directCount}</p><p className="text-xs text-ink-3">Direct referrals</p></article>
        <article className="rounded-2xl border border-line/15 bg-surface/[.035] p-4"><Network className="h-4 w-4 text-accent"/><p className="mt-2 text-2xl font-semibold text-ink">{network.teamCount}</p><p className="text-xs text-ink-3">Team members</p></article>
        <article className="rounded-2xl border border-line/15 bg-surface/[.035] p-4"><Users className="h-4 w-4 text-accent"/><p className="mt-2 text-2xl font-semibold text-ink">{network.members.filter(m => m.role === 'owner').length}</p><p className="text-xs text-ink-3">Team owners</p></article>
      </div>
      {levels.map(group => <article key={group.level} className="rounded-2xl border border-line/15 bg-surface/[.025] p-4">
        <div className="flex items-center justify-between gap-3"><h3 className="text-sm font-semibold text-ink">Level {group.level}</h3><span className="text-xs text-ink-3">{group.members.length} members</span></div>
        {group.members.length ? <div className="mt-3 grid gap-2 sm:grid-cols-2">{group.members.map(member => <div key={member.memberId} className="rounded-xl border border-line/10 bg-surface/[.035] p-3"><p className="break-all text-xs font-semibold text-ink">{member.memberId}</p><p className="mt-1 text-[11px] text-ink-3">{member.role} · Joined {new Date(member.joinedAt).toLocaleDateString()}</p></div>)}</div> : <p className="mt-2 text-xs text-ink-3">No members at this level yet.</p>}
      </article>)}
    </>}
  </section>;
}
