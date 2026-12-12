import { useState } from 'react';
import { CreditCard, Network, Users, Wallet } from 'lucide-react';
import { MemberReferralsPanel } from '@/components/MemberReferralsPanel';
import { AppwriteNetworkPanel } from '@/components/AppwriteNetworkPanel';
import { IndependentFinancePanel } from '@/components/IndependentFinancePanel';
import { CompanyPaymentAddressView } from '@/components/CompanyPaymentAddressView';
import { useAuthSession } from '@/hooks/useAuthSession';
import { MemberUsernameSettings } from '@/components/MemberUsernameSettings';
import { MemberProfileDialBox } from '@/components/MemberProfileDialBox';

type AccountTab = 'referrals' | 'network' | 'earnings' | 'payments';
const tabs: { id: AccountTab; label: string; icon: typeof Users }[] = [
  { id: 'referrals', label: 'Referrals', icon: Users },
  { id: 'network', label: 'My Network', icon: Network },
  { id: 'earnings', label: 'Earnings', icon: Wallet },
  { id: 'payments', label: 'Payments', icon: CreditCard },
];

export function AccountHub() {
  const [tab, setTab] = useState<AccountTab>('referrals');
  const { session } = useAuthSession();
  const userId = session?.user.id || '';
  const email = session?.user.email || '';

  return (
    <section className="mt-8 space-y-5">
      <MemberProfileDialBox email={email} />
      <MemberUsernameSettings />
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent">Your membership · your growth</p>
        <h2 className="mt-1 text-2xl font-semibold tracking-tight text-ink">My Account</h2>
        <p className="mt-1 max-w-2xl text-sm text-ink-2">Manage your invitations, follow your network, review recorded earnings and view company payment details.</p>
      </div>
      <div className="grid grid-cols-2 gap-2 rounded-2xl border border-line/10 bg-surface/[0.035] p-1.5 sm:grid-cols-4">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" onClick={() => setTab(id)} aria-pressed={tab === id}
            className={`flex min-w-0 items-center justify-center gap-2 rounded-xl px-2 py-3 text-xs font-semibold transition-colors sm:text-sm ${tab === id ? 'bg-surface/[0.14] text-ink shadow-sm' : 'text-ink-2 hover:bg-surface/[0.06]'}`}>
            <Icon className="h-4 w-4 shrink-0" /><span className="truncate">{label}</span>
          </button>
        ))}
      </div>
      {tab === 'referrals' && (userId ? <MemberReferralsPanel userId={userId} email={email} /> : <p className="text-sm text-ink-2">Loading your account…</p>)}
      {tab === 'network' && <AppwriteNetworkPanel />}
      {tab === 'earnings' && <IndependentFinancePanel />}
      {tab === 'payments' && <CompanyPaymentAddressView />}
    </section>
  );
}
