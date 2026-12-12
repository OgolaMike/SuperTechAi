import { useEffect, useState } from 'react';
import { Camera, CheckCircle2, Loader2, ShieldCheck, UserRound, X } from 'lucide-react';
import { appwriteAccount, appwriteFilePreviewUrl, appwriteUploadFile } from '@/lib/appwrite';
import { getIndependentProfile, updateIndependentProfile } from '@/lib/independentApi';

const AVATAR_BUCKET = 'connect-media';
const AVATAR_PREF = 'supertechAvatarFileId';

type ProfileState = { id: string; displayName: string; username: string; onboardingStatus: string };
type AvatarPrefs = { [AVATAR_PREF]?: string };

function initials(name: string, email: string) {
  const value = name.trim() || email.split('@')[0] || 'ST';
  return value.split(/[\s._-]+/).filter(Boolean).slice(0, 2).map(part => part[0]?.toUpperCase()).join('') || 'ST';
}

export function MemberAvatarButton({ email, onOpen }: { email: string; onOpen: () => void }) {
  const [avatarUrl, setAvatarUrl] = useState('');
  const [label, setLabel] = useState('');
  useEffect(() => {
    let active = true;
    const refresh = () => {
      void Promise.all([appwriteAccount.getPrefs(), getIndependentProfile()]).then(([prefs, profile]) => {
        if (!active) return;
        const fileId = (prefs as AvatarPrefs)[AVATAR_PREF];
        setAvatarUrl(typeof fileId === 'string' && fileId ? appwriteFilePreviewUrl(AVATAR_BUCKET, fileId) + '?v=' + Date.now() : '');
        setLabel(profile.username || profile.displayName || email);
      }).catch(() => { if (active) setLabel(email); });
    };
    refresh();
    window.addEventListener('supertech:profile-updated', refresh);
    return () => { active = false; window.removeEventListener('supertech:profile-updated', refresh); };
  }, [email]);
  return (
    <button type="button" onClick={onOpen} aria-label="Open your profile" title="My profile"
      className="group flex shrink-0 items-center gap-2 rounded-full border border-accent/30 bg-canvas/55 py-1 pl-1 pr-3 transition hover:border-accent/70 hover:bg-accent/[.07]">
      <span className="relative grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-full border border-accent/45 bg-[radial-gradient(circle_at_35%_25%,rgba(34,230,255,.28),rgba(212,175,55,.14)_55%,rgba(5,12,24,.95))] text-xs font-black text-accent shadow-[0_0_18px_-7px_rgba(34,230,255,.8)]">
        {avatarUrl ? <img src={avatarUrl} alt="" className="h-full w-full object-cover" onError={() => setAvatarUrl('')}/> : initials(label, email)}
      </span>
      <span className="hidden max-w-28 text-left sm:block"><span className="block text-[9px] font-bold uppercase tracking-[.15em] text-ink-3">Profile</span><span className="block truncate text-xs font-semibold text-ink">{label ? '@' + label : 'My account'}</span></span>
      <UserRound className="h-3.5 w-3.5 text-accent/80 sm:hidden"/>
    </button>
  );
}

export function MemberProfileDialBox({ email }: { email: string }) {
  const [profile, setProfile] = useState<ProfileState | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [avatarFileId, setAvatarFileId] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = async () => {
    const [nextProfile, prefs] = await Promise.all([getIndependentProfile(), appwriteAccount.getPrefs()]);
    const fileId = typeof (prefs as AvatarPrefs)[AVATAR_PREF] === 'string' ? String((prefs as AvatarPrefs)[AVATAR_PREF]) : '';
    setProfile(nextProfile);
    setDisplayName(nextProfile.displayName || '');
    setAvatarFileId(fileId);
    setAvatarUrl(fileId ? appwriteFilePreviewUrl(AVATAR_BUCKET, fileId) : '');
  };

  useEffect(() => {
    let active = true;
    void Promise.all([getIndependentProfile(), appwriteAccount.getPrefs()]).then(([nextProfile, prefs]) => {
      if (!active) return;
      const fileId = typeof (prefs as AvatarPrefs)[AVATAR_PREF] === 'string' ? String((prefs as AvatarPrefs)[AVATAR_PREF]) : '';
      setProfile(nextProfile);
      setDisplayName(nextProfile.displayName || '');
      setAvatarFileId(fileId);
      setAvatarUrl(fileId ? appwriteFilePreviewUrl(AVATAR_BUCKET, fileId) : '');
    }).catch(e => { if (active) setError(e instanceof Error ? e.message : 'Your profile could not be loaded.'); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const saveDetails = async () => {
    if (displayName.trim().length > 120) { setError('Your name must be 120 characters or fewer.'); return; }
    setSaving(true); setError(''); setNotice('');
    try {
      const updated = await updateIndependentProfile(displayName.trim());
      setProfile(updated);
      setNotice('Your personal details have been saved.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Your details could not be saved.'); }
    finally { setSaving(false); }
  };

  const uploadAvatar = async (file?: File) => {
    if (!file) return;
    setError(''); setNotice('');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { setError('Choose a JPG, PNG or WebP image.'); return; }
    if (file.size > 5 * 1024 * 1024) { setError('Your profile image must be 5 MB or smaller.'); return; }
    if (!profile?.id) { setError('Your profile is still loading. Please retry.'); return; }
    setUploading(true);
    let newFileId = '';
    try {
      const uploaded = await appwriteUploadFile(AVATAR_BUCKET, file, [
        `read("user:${profile.id}")`, `update("user:${profile.id}")`, `delete("user:${profile.id}")`,
      ]);
      newFileId = uploaded.$id;
      const prefs = await appwriteAccount.getPrefs();
      await appwriteAccount.updatePrefs({ ...prefs, [AVATAR_PREF]: newFileId });
      const previous = avatarFileId;
      setAvatarFileId(newFileId);
      setAvatarUrl(appwriteFilePreviewUrl(AVATAR_BUCKET, newFileId) + '&v=' + Date.now());
      setNotice('Your profile photo is updated.');\n      window.dispatchEvent(new Event('supertech:profile-updated'));
      if (previous && previous !== newFileId) await appwriteAccount.deleteFile(AVATAR_BUCKET, previous).catch(() => undefined);
    } catch (e) {
      if (newFileId) await appwriteAccount.deleteFile(AVATAR_BUCKET, newFileId).catch(() => undefined);
      setError(e instanceof Error ? e.message : 'Your profile photo could not be saved.');
    } finally { setUploading(false); }
  };

  const removeAvatar = async () => {
    if (!avatarFileId) return;
    setUploading(true); setError(''); setNotice('');
    try {
      const prefs = await appwriteAccount.getPrefs();
      const next = { ...prefs }; delete next[AVATAR_PREF];
      await appwriteAccount.updatePrefs(next);
      await appwriteAccount.deleteFile(AVATAR_BUCKET, avatarFileId).catch(() => undefined);
      setAvatarFileId(''); setAvatarUrl(''); setNotice('Your profile photo has been removed.');\n      window.dispatchEvent(new Event('supertech:profile-updated'));
    } catch (e) { setError(e instanceof Error ? e.message : 'Your profile photo could not be removed.'); }
    finally { setUploading(false); }
  };

  return (
    <section className="relative overflow-hidden rounded-[1.6rem] border border-accent/25 bg-[linear-gradient(135deg,rgba(9,18,32,.98),rgba(14,25,41,.94)_55%,rgba(8,13,25,.98))] p-4 shadow-[0_20px_60px_-38px_rgba(34,230,255,.35)] sm:p-6">
      <div className="pointer-events-none absolute -right-12 -top-20 h-52 w-52 rounded-full bg-accent/10 blur-3xl"/>
      <div className="relative flex flex-wrap items-start justify-between gap-4">
        <div><p className="text-[10px] font-bold uppercase tracking-[.24em] text-accent">Personal identity</p><h3 className="mt-1 text-xl font-bold tracking-tight text-white sm:text-2xl">My Profile</h3><p className="mt-1 max-w-xl text-xs leading-5 text-slate-300">Your personal details and member identity, securely managed in SuperTech AI.</p></div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-400/[.08] px-2.5 py-1.5 text-[10px] font-semibold text-emerald-200"><ShieldCheck className="h-3.5 w-3.5"/>Private account</span>
      </div>
      {loading ? <div className="relative mt-6 flex items-center gap-2 text-sm text-slate-300"><Loader2 className="h-4 w-4 animate-spin"/>Loading your profile…</div> : (
        <div className="relative mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
          <div className="flex flex-col items-center justify-center rounded-2xl border border-white/10 bg-black/15 p-5 text-center">
            <div className="relative grid h-28 w-28 place-items-center overflow-hidden rounded-full border-2 border-accent/60 bg-[radial-gradient(circle_at_35%_25%,rgba(34,230,255,.24),rgba(212,175,55,.14)_55%,rgba(5,12,24,.95))] text-3xl font-black text-accent shadow-[0_0_34px_-10px_rgba(34,230,255,.8)]">
              {avatarUrl ? <img src={avatarUrl} alt="Your profile" className="h-full w-full object-cover" onError={() => setAvatarUrl('')}/> : initials(profile?.username || displayName, email)}
            </div>
            <p className="mt-3 text-sm font-semibold text-white">{profile?.username ? '@' + profile.username : displayName || 'SuperTech member'}</p>
            <p className="mt-1 text-[11px] text-slate-400">Your member profile photo</p>
            <label className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-xl border border-accent/35 bg-accent/10 px-4 py-2.5 text-xs font-bold text-accent transition hover:bg-accent/15">
              {uploading ? <Loader2 className="h-4 w-4 animate-spin"/> : <Camera className="h-4 w-4"/>}{avatarFileId ? 'Change photo' : 'Upload photo'}
              <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={uploading} onChange={e => { void uploadAvatar(e.target.files?.[0]); e.currentTarget.value = ''; }}/>
            </label>
            {avatarFileId && <button type="button" disabled={uploading} onClick={() => void removeAvatar()} className="mt-2 inline-flex items-center gap-1.5 text-[11px] text-slate-400 hover:text-rose-300"><X className="h-3 w-3"/>Remove photo</button>}
            <p className="mt-3 text-[10px] leading-4 text-slate-500">JPG, PNG or WebP · max 5 MB · visible only to you</p>
          </div>
          <div className="space-y-3 rounded-2xl border border-white/10 bg-black/15 p-4 sm:p-5">
            <div className="grid gap-3 sm:grid-cols-2">
              <div><p className="text-[10px] font-semibold uppercase tracking-[.14em] text-slate-400">Unique username</p><p className="mt-1 break-all text-sm font-semibold text-accent">{profile?.username ? '@' + profile.username : 'Not set yet'}</p></div>
              <div><p className="text-[10px] font-semibold uppercase tracking-[.14em] text-slate-400">Membership status</p><p className="mt-1 text-sm font-semibold capitalize text-white">{profile?.onboardingStatus?.replace(/_/g, ' ') || 'Pending'}</p></div>
            </div>
            <div><label htmlFor="member-display-name" className="text-[10px] font-semibold uppercase tracking-[.14em] text-slate-400">Full name</label><input id="member-display-name" value={displayName} onChange={e => setDisplayName(e.target.value)} maxLength={120} placeholder="Enter your full name" className="mt-1.5 w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-3 text-sm text-white outline-none transition placeholder:text-slate-600 focus:border-accent/60"/></div>
            <div><p className="text-[10px] font-semibold uppercase tracking-[.14em] text-slate-400">Email address</p><p className="mt-1 break-all text-sm text-slate-200">{email}</p><p className="mt-1 text-[10px] text-slate-500">Used for account security and service communication.</p></div>
            <div><p className="text-[10px] font-semibold uppercase tracking-[.14em] text-slate-400">Member ID</p><p className="mt-1 break-all font-mono text-[11px] text-slate-400">{profile?.id || '—'}</p></div>
            <div className="flex justify-end"><button type="button" disabled={saving || displayName.trim() === (profile?.displayName || '')} onClick={() => void saveDetails()} className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-xs font-black text-slate-950 disabled:cursor-not-allowed disabled:opacity-40">{saving ? <Loader2 className="h-4 w-4 animate-spin"/> : <CheckCircle2 className="h-4 w-4"/>}Save details</button></div>
          </div>
        </div>
      )}
      {error && <p role="alert" className="relative mt-4 rounded-xl border border-rose-400/25 bg-rose-500/10 p-3 text-xs text-rose-200">{error}</p>}
      {notice && <p role="status" className="relative mt-4 flex items-center gap-2 rounded-xl border border-emerald-400/25 bg-emerald-500/10 p-3 text-xs text-emerald-200"><CheckCircle2 className="h-4 w-4 shrink-0"/>{notice}</p>}
    </section>
  );
}
