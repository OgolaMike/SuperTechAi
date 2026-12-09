import { useEffect, useState } from 'react';
import { BrandAssembly } from '@/components/BrandAssembly';
import { MaintenanceScreen } from '@/components/MaintenanceScreen';
import { Loader2, WifiOff } from 'lucide-react';
import { AuthScreen } from '@/components/AuthScreen';
import { PendingApproval } from '@/components/PendingApproval';
import { UplineRequired } from '@/components/UplineRequired';
import { IndependentTradingTerminal } from '@/components/IndependentTradingTerminal';
import { isTemporaryServiceFailure, useAuthSession } from '@/hooks/useAuthSession';
import { signOut } from '@/lib/auth';
import { activateMemberReferral, assignMemberToGenesis, getMemberReferralProfile } from '@/lib/independentApi';

type NetworkState = 'checking' | 'assigned' | 'required' | 'error';

export function AuthGate() {
  const { ready, session, isAdmin, isApproved, accessError, accessErrorMessage, isPasswordRecovery, isEmailConfirmed, maintenance } = useAuthSession();
  const [networkState, setNetworkState] = useState<NetworkState>('checking');
  const [networkError, setNetworkError] = useState('');
  const [networkRetry, setNetworkRetry] = useState(0);

  useEffect(() => {
    if (!session || !isApproved || isAdmin) {
      setNetworkState('assigned');
      return;
    }
    let active = true;
    setNetworkState('checking');
    setNetworkError('');
    const referralCode = window.localStorage.getItem('supertech-referral-code');
    void getMemberReferralProfile()
      .then(async profile => {
        if (!active) return;
        if (profile.assigned) {
          window.localStorage.removeItem('supertech-referral-code');
          setNetworkState('assigned');
          return;
        }
        if (!referralCode) {
          const genesisAssignment = await assignMemberToGenesis();
          if (!active) return;
          setNetworkState(genesisAssignment.assigned ? 'assigned' : 'required');
          return;
        }
        const activated = await activateMemberReferral(referralCode);
        if (!active) return;
        if (activated.assigned) {
          window.localStorage.removeItem('supertech-referral-code');
          setNetworkState('assigned');
        } else {
          setNetworkState('required');
        }
      })
      .catch(error => {
        if (!active) return;
        setNetworkError(error instanceof Error ? error.message : 'The member network service is unavailable.');
        setNetworkState('error');
      });
    return () => { active = false; };
  }, [session?.user.id, isApproved, isAdmin, networkRetry]);

  useEffect(() => {
    if (networkState !== 'error' || !isTemporaryServiceFailure(networkError)) return;
    const retry = window.setInterval(() => {
      if (navigator.onLine) setNetworkRetry(value => value + 1);
    }, 30_000);
    return () => window.clearInterval(retry);
  }, [networkState, networkError]);

  useEffect(() => {
    const handler = () => { void signOut(); };
    window.addEventListener('supertech-independent-signout', handler);
    return () => window.removeEventListener('supertech-independent-signout', handler);
  }, []);

  if (!ready) return <main className="startup-screen flex min-h-screen flex-col items-center justify-center bg-canvas px-5 text-ink"><BrandAssembly size="large" /><p className="mt-8 text-xs font-semibold uppercase tracking-[.28em] text-accent">Be part of the AI revolution</p><p className="mt-3 text-sm text-ink-2">Preparing your SuperTech Ai experience…</p></main>;
  if (maintenance) return <MaintenanceScreen onRetry={() => window.dispatchEvent(new Event('appwrite-auth-changed'))} />;
  if (isPasswordRecovery) return <AuthScreen recoveryMode />;
  if (isEmailConfirmed) return <AuthScreen confirmationMode />;
  if (accessError) return <div className="flex min-h-screen items-center justify-center bg-canvas px-4 text-ink"><div className="w-full max-w-md rounded-2xl border border-line/20 bg-surface/[.92] p-6 text-center shadow-2xl"><WifiOff className="mx-auto mb-3 h-8 w-8 text-warn" /><h1 className="text-xl font-semibold">We couldn't verify your account</h1><p className="mt-2 text-sm leading-6 text-ink-2">{accessErrorMessage || 'Check your connection and confirm that this website is registered as a Web platform in Appwrite. Your account has not been changed.'}</p><button onClick={() => window.location.reload()} className="mt-5 rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-white">Retry</button></div></div>;
  if (!session) return <AuthScreen />;
  if (!isApproved) return <PendingApproval />;
  if (!isAdmin && networkState === 'checking') return <div className="flex min-h-screen items-center justify-center bg-canvas text-ink"><div className="flex items-center gap-3 text-sm text-ink-2"><Loader2 className="h-5 w-5 animate-spin text-accent" /> Verifying your member network…</div></div>;
  if (!isAdmin && networkState === 'error' && isTemporaryServiceFailure(networkError)) return <MaintenanceScreen onRetry={() => setNetworkRetry(value => value + 1)} />;
  if (!isAdmin && networkState === 'error') return <div className="flex min-h-screen items-center justify-center bg-canvas px-4 text-ink"><div className="w-full max-w-md rounded-2xl border border-line/15 bg-surface/[.04] p-6 text-center"><WifiOff className="mx-auto mb-3 h-8 w-8 text-amber-400" /><h1 className="text-xl font-semibold">We couldn't verify your team</h1><p className="mt-2 text-sm leading-6 text-ink-2">{networkError}</p><button onClick={() => setNetworkRetry(value => value + 1)} className="mt-5 rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-canvas">Try again</button></div></div>;
  if (!isAdmin && networkState === 'required') return <UplineRequired onActivated={() => setNetworkState('assigned')} />;
  return <IndependentTradingTerminal email={session.user.email} userId={session.user.id} isAdmin={isAdmin} />;
}
