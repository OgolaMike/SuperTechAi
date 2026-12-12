import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, ShieldCheck, Users, UserPlus } from 'lucide-react';
import { assignAdminOwnerTeam, fetchAdminOwnerTeams, getAdminMembers, type AdminMember, type AdminOwnerTeam } from '@/lib/independentApi';

const panel = 'rounded-2xl border border-line/15 bg-surface/[.035] p-4 sm:p-5';

export function GovernancePanel() {
  const [owners, setOwners] = useState<AdminOwnerTeam[]>([]);
  const [members, setMembers] = useState<AdminMember[]>([]);
  const [selected, setSelected] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [teamResult, memberResult] = await Promise.all([fetchAdminOwnerTeams(), getAdminMembers()]);
      setOwners(teamResult.slots || []);
      setMembers(memberResult.members || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Owner teams could not be loaded.');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const ownerIds = useMemo(() => new Set(owners.map(owner => owner.userId)), [owners]);
  const candidates = useMemo(() => members.filter(member =>
    member.status === 'approved' && member.emailConfirmed && !member.isAdmin && !ownerIds.has(member.id)
  ), [members, ownerIds]);

  const assign = async () => {
    if (!selected) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await assignAdminOwnerTeam(selected);
      setNotice(`Owner team ${result.slot} has been assigned successfully.`);
      setSelected('');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Owner team assignment failed.');
    } finally { setBusy(false); }
  };

  return <section className="mt-8 space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[.2em] text-accent">Company administration</p>
        <h2 className="mt-1 text-2xl font-semibold text-ink">Owners & Team Management</h2>
        <p className="mt-1 max-w-2xl text-sm text-ink-2">Manage the company’s five owner teams. Only verified, approved members can be assigned. Owner changes are performed by the secure Appwrite service.</p>
      </div>
      <button onClick={() => void load()} disabled={loading || busy} className="inline-flex items-center gap-2 rounded-xl border border-line/15 px-3 py-2 text-sm text-ink-2 disabled:opacity-50"><RefreshCw className={loading ? 'h-4 w-4 animate-spin' : 'h-4 w-4'}/>Refresh</button>
    </div>

    <div className="grid gap-3 sm:grid-cols-3">
      <article className={panel}><Users className="h-4 w-4 text-accent"/><p className="mt-2 text-2xl font-semibold text-ink">{owners.length}/5</p><p className="text-xs text-ink-3">Owner teams assigned</p></article>
      <article className={panel}><ShieldCheck className="h-4 w-4 text-accent"/><p className="mt-2 text-2xl font-semibold text-ink">{candidates.length}</p><p className="text-xs text-ink-3">Eligible approved members</p></article>
      <article className={panel}><Users className="h-4 w-4 text-accent"/><p className="mt-2 text-2xl font-semibold text-ink">{members.length}</p><p className="text-xs text-ink-3">Registered accounts</p></article>
    </div>

    {error && <p role="alert" className="rounded-xl border border-down/25 p-3 text-sm text-down">{error}</p>}
    {notice && <p role="status" className="rounded-xl border border-up/25 p-3 text-sm text-up">{notice}</p>}

    <div className="grid gap-3 sm:grid-cols-2">
      {Array.from({ length: 5 }, (_, index) => {
        const owner = owners.find(item => item.slot === index + 1);
        return <article key={index} className={panel}>
          <p className="text-xs font-semibold uppercase tracking-wider text-accent">Owner team {index + 1}</p>
          {owner ? <>
            <h3 className="mt-2 break-all text-base font-semibold text-ink">{owner.email}</h3>
            <p className="mt-1 break-all text-xs text-ink-3">Account: {owner.userId}</p>
            <p className="mt-2 text-xs text-ink-3">Assigned {owner.createdAt ? new Date(owner.createdAt).toLocaleDateString() : '—'}</p>
          </> : <p className="mt-2 text-sm text-ink-3">Awaiting an approved member assignment.</p>}
        </article>;
      })}
    </div>

    {owners.length < 5 && <div className={panel}>
      <div className="flex items-center gap-2"><UserPlus className="h-5 w-5 text-accent"/><h3 className="font-semibold text-ink">Assign the next owner team</h3></div>
      <p className="mt-1 text-sm text-ink-2">Select an approved, email-verified member who has not already built a direct referral team. This protects existing referral trees from being unexpectedly moved.</p>
      <div className="mt-4 flex flex-col gap-3 sm:flex-row">
        <select value={selected} onChange={event => setSelected(event.target.value)} className="min-w-0 flex-1 rounded-xl border border-line/20 bg-canvas px-3 py-2.5 text-sm text-ink">
          <option value="">Choose an eligible member…</option>
          {candidates.map(member => <option key={member.id} value={member.id}>{member.name || member.email} · {member.email}</option>)}
        </select>
        <button onClick={() => void assign()} disabled={!selected || busy || loading} className="inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-canvas disabled:opacity-50">{busy ? 'Assigning…' : 'Assign owner team'}</button>
      </div>
      {!loading && candidates.length === 0 && <p className="mt-3 text-xs text-ink-3">No eligible members are currently available.</p>}
    </div>}

    <p className="text-xs leading-5 text-ink-3">For safety, this release does not deactivate or transfer an existing owner team. That requires a controlled migration of its referral members and a separate audit trail.</p>
  </section>;
}
