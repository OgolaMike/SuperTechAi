import { useCallback, useEffect, useState } from 'react';
import { assignCompanyMember, getCompanyTeams, setCompanyMemberNetworkStatus } from '@/lib/independentApi';
import { RefreshCw, ShieldCheck, Users, UserRoundCog } from 'lucide-react';

type Team = Awaited<ReturnType<typeof getCompanyTeams>>['teams'][number];

export function AppwriteOwnersWorkspace() {
  const [teams,setTeams]=useState<Team[]>([]);
  const [ownerCount,setOwnerCount]=useState(0);
  const [remaining,setRemaining]=useState(5);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState('');
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [memberId,setMemberId]=useState('');
  const [teamOwnerId,setTeamOwnerId]=useState('');

  const load=useCallback(async()=>{
    setLoading(true);setError('');
    try{const data=await getCompanyTeams();setTeams(data.teams);setOwnerCount(data.ownerCount);setRemaining(data.remainingSlots);setTeamOwnerId(current=>current||data.teams[0]?.ownerId||'');}
    catch(e){setError(e instanceof Error?e.message:'Company teams could not be loaded.');}
    finally{setLoading(false);}
  },[]);
  useEffect(()=>{void load();},[load]);

  const assign=async()=>{
    if(!memberId.trim()||!teamOwnerId){setError('Enter a member account ID and select a team.');return;}
    setBusy(memberId);setError('');setNotice('');
    try{await assignCompanyMember(memberId.trim(),teamOwnerId);setMemberId('');setNotice('Member assigned to the selected company team.');await load();}
    catch(e){setError(e instanceof Error?e.message:'Member assignment failed.');}
    finally{setBusy('');}
  };
  const toggle=async(id:string,status:string)=>{
    const next=status==='active'?'suspended':'active';
    setBusy(id);setError('');setNotice('');
    try{await setCompanyMemberNetworkStatus(id,next);setNotice('Member network status updated.');await load();}
    catch(e){setError(e instanceof Error?e.message:'Member status update failed.');}
    finally{setBusy('');}
  };

  return <section className="mt-8 space-y-5">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div><p className="text-xs font-bold uppercase tracking-[.2em] text-accent">Company administration</p><h2 className="mt-1 text-2xl font-semibold text-ink">Owners &amp; Teams</h2><p className="mt-1 text-sm text-ink-2">Manage the five company teams, assign members and control network access.</p></div>
      <button onClick={()=>void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-line/20 px-3 py-2 text-sm text-ink-2"><RefreshCw className={loading?'h-4 w-4 animate-spin':'h-4 w-4'}/>Refresh</button>
    </header>
    <div className="grid gap-3 sm:grid-cols-3">
      <article className="rounded-2xl border border-line/15 bg-surface/[.04] p-4"><ShieldCheck className="h-5 w-5 text-accent"/><p className="mt-2 text-2xl font-semibold text-ink">{ownerCount}/5</p><p className="text-xs text-ink-3">Company team owners</p></article>
      <article className="rounded-2xl border border-line/15 bg-surface/[.04] p-4"><Users className="h-5 w-5 text-accent"/><p className="mt-2 text-2xl font-semibold text-ink">{teams.reduce((n,t)=>n+t.memberCount,0)}</p><p className="text-xs text-ink-3">Members across listed teams</p></article>
      <article className="rounded-2xl border border-line/15 bg-surface/[.04] p-4"><UserRoundCog className="h-5 w-5 text-accent"/><p className="mt-2 text-2xl font-semibold text-ink">{remaining}</p><p className="text-xs text-ink-3">Available team-owner slots</p></article>
    </div>
    {error&&<p role="alert" className="rounded-xl border border-down/25 bg-down/5 p-3 text-sm text-down">{error}</p>}
    {notice&&<p role="status" className="rounded-xl border border-up/25 bg-up/5 p-3 text-sm text-up">{notice}</p>}
    <article className="rounded-2xl border border-line/15 bg-surface/[.035] p-4 sm:p-5">
      <h3 className="font-semibold text-ink">Assign a member to a team</h3>
      <p className="mt-1 text-xs text-ink-2">Use the member's Appwrite account ID. Only active company team owners can receive assignments.</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
        <input value={memberId} onChange={e=>setMemberId(e.target.value)} placeholder="Member Appwrite ID" className="min-w-0 rounded-xl border border-line/20 bg-canvas px-3 py-2.5 text-sm text-ink"/>
        <select value={teamOwnerId} onChange={e=>setTeamOwnerId(e.target.value)} className="min-w-0 rounded-xl border border-line/20 bg-canvas px-3 py-2.5 text-sm text-ink"><option value="">Select team</option>{teams.filter(t=>t.status==='active').map(t=><option key={t.ownerId} value={t.ownerId}>Team · {t.ownerId.slice(0,8)}</option>)}</select>
        <button onClick={()=>void assign()} disabled={!!busy||!memberId.trim()||!teamOwnerId} className="rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-canvas disabled:opacity-50">Assign</button>
      </div>
    </article>
    {loading&&!teams.length?<p className="py-8 text-center text-sm text-ink-2">Loading company teams…</p>:teams.map((team,index)=><article key={team.ownerId} className="rounded-2xl border border-line/15 bg-surface/[.035] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[.16em] text-accent">Company team {index+1}</p><p className="mt-1 break-all font-mono text-xs text-ink-2">{team.ownerId}</p><p className="mt-1 text-xs text-ink-3">{team.memberCount} members · {team.status}</p></div><span className="rounded-full border border-line/20 px-3 py-1 text-xs capitalize text-ink-2">{team.status}</span></div>
      {team.members.length>0?<div className="mt-3 space-y-2">{team.members.map(member=><div key={member.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line/10 p-3"><div className="min-w-0"><p className="break-all text-xs font-semibold text-ink">{member.email||member.id}</p><p className="mt-1 text-[10px] text-ink-3">{member.id} · {member.status}</p></div><button disabled={!!busy} onClick={()=>void toggle(member.id,member.status)} className="rounded-lg border border-line/20 px-3 py-2 text-[11px] font-semibold text-ink-2 disabled:opacity-50">{busy===member.id?'Saving…':member.status==='active'?'Suspend':'Reactivate'}</button></div>)}</div>:<p className="mt-3 rounded-xl border border-line/10 p-3 text-xs text-ink-3">No members assigned to this team yet.</p>}
    </article>)}
    {!loading&&ownerCount>5&&<p className="rounded-xl border border-down/25 p-3 text-xs text-down">More than five owner records exist. Review these records before making further assignments.</p>}
    <p className="text-[11px] leading-5 text-ink-3">Network suspension blocks referral-network participation. It does not replace membership approval, account suspension or financial controls.</p>
  </section>;
}
