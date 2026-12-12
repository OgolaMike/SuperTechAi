import { useEffect, useState } from "react";
import { AtSign, CheckCircle2, Loader2, ShieldCheck } from "lucide-react";
import { getIndependentProfile, updateIndependentUsername } from "@/lib/independentApi";

export function MemberUsernameSettings() {
  const [username,setUsername]=useState("");
  const [saved,setSaved]=useState("");
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  useEffect(()=>{let active=true;void getIndependentProfile().then(profile=>{if(active){setUsername(profile.username||"");setSaved(profile.username||"");}}).catch(e=>{if(active)setError(e instanceof Error?e.message:"Could not load your username.");}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[]);
  const normalized=username.trim().replace(/^@+/,"").toLowerCase();
  const valid=/^[a-z0-9][a-z0-9_]{1,18}[a-z0-9]$/.test(normalized)&&!["admin","administrator","support","supertech","supertechai","system","moderator","root","null","undefined"].includes(normalized);
  const save=async()=>{
    if(!valid){setError("Use 3–20 characters: lowercase letters, numbers or underscores. Start and end with a letter or number.");return;}
    setSaving(true);setError("");setNotice("");
    try{const result=await updateIndependentUsername(normalized);setUsername(result.username);setSaved(result.username);setNotice("Your username is saved and reserved.");window.dispatchEvent(new Event("supertech:profile-updated"));}
    catch(e){const message=e instanceof Error?e.message:"Could not save username.";setError(message==="username_taken"?"That username is already taken. Please choose another.":message==="username_invalid"?"That username format is not allowed.":message);}
    finally{setSaving(false);}
  };
  return <section className="rounded-2xl border border-accent/25 bg-[linear-gradient(125deg,rgba(11,20,34,.94),rgba(8,13,24,.9))] p-4 sm:p-5">
    <div className="flex items-center gap-2 text-accent"><AtSign className="h-5 w-5"/><p className="text-xs font-bold uppercase tracking-[.18em]">Your SuperTech username</p></div>
    <h3 className="mt-2 text-lg font-semibold text-white">Choose how members identify you</h3>
    <p className="mt-1 text-sm leading-5 text-slate-300">Your unique username will be used across SuperTech Connect for chats, calls, posts and member references. It is not your email address.</p>
    {loading?<div className="mt-4 flex items-center gap-2 text-sm text-slate-300"><Loader2 className="h-4 w-4 animate-spin"/>Loading username…</div>:<>
      <label htmlFor="supertech-username" className="mt-4 block text-xs font-semibold text-slate-300">Username</label>
      <div className="mt-1 flex items-center rounded-xl border border-white/15 bg-black/20 focus-within:border-accent/60"><span className="pl-3 text-accent">@</span><input id="supertech-username" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={20} value={username} onChange={e=>{setUsername(e.target.value.replace(/^@+/,"").toLowerCase());setError("");setNotice("");}} placeholder="your_username" className="min-w-0 flex-1 bg-transparent px-2 py-3 text-sm text-white outline-none"/></div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2"><p className="text-[11px] text-slate-400">3–20 characters · letters, numbers and underscores</p><p className="text-xs font-semibold text-accent">{normalized?"@"+normalized:"Preview your username"}</p></div>
      {error&&<p role="alert" className="mt-3 rounded-lg border border-red-400/25 bg-red-500/10 p-2.5 text-xs text-red-200">{error}</p>}
      {notice&&<p role="status" className="mt-3 flex items-center gap-2 rounded-lg border border-emerald-400/25 bg-emerald-500/10 p-2.5 text-xs text-emerald-200"><CheckCircle2 className="h-4 w-4 shrink-0"/>{notice}</p>}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3"><p className="flex items-center gap-1.5 text-[11px] text-slate-400"><ShieldCheck className="h-3.5 w-3.5 text-emerald-400"/>Unique across all members</p><button type="button" disabled={saving||!valid||normalized===saved} onClick={()=>void save()} className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-slate-950 disabled:cursor-not-allowed disabled:opacity-40">{saving&&<Loader2 className="h-4 w-4 animate-spin"/>}{saved?"Save username":"Claim username"}</button></div>
      {!saved&&<p className="mt-3 text-xs text-amber-200">Set your username to start using private messages and calls.</p>}
    </>}
  </section>;
}
