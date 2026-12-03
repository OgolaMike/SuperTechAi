import { useState } from 'react';
import {
  Activity, BarChart3, Bell, Bot, Cable, ChevronUp, BrainCircuit,
  GraduationCap, Gavel, Landmark, LayoutDashboard, Link2, ListOrdered,
  Megaphone, MoreHorizontal, Repeat2, Sparkles, Users, CreditCard,
  UserRoundPlus, X, Archive, CandlestickChart, Wallet, ChartNoAxesCombined,
} from 'lucide-react';

export type View = 'personal-ai' | 'dashboard' | 'ctrader' | 'super' | 'crypto' | 'deriv-market' | 'exchange-markets' | 'records' | 'orders' | 'alerts' | 'admin' | 'mt5' | 'referrals' | 'earnings' | 'finance' | 'binance' | 'okx' | 'network' | 'academy' | 'governance' | 'break-retest' | 'bubble-history' | 'strategies' | 'marketing' | 'connections' | 'smart-community';

type NavItem = { id: View; label: string; mobileLabel?: string; icon: typeof LayoutDashboard; adminOnly?: boolean };

const PRIMARY: NavItem[] = [
  { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
  { id: 'super', label: 'Super Signals', icon: Sparkles },
  { id: 'crypto', label: 'Crypto Market', mobileLabel: 'Crypto', icon: BarChart3 },
  { id: 'deriv-market', label: 'Deriv Market', mobileLabel: 'Deriv', icon: Activity },
  { id: 'exchange-markets', label: 'Exchange Markets', mobileLabel: 'Exchanges', icon: BarChart3 },
  { id: 'binance', label: 'Automated Trading', mobileLabel: 'Automate', icon: Bot },
  { id: 'referrals', label: 'Account', icon: UserRoundPlus },
];

const MORE_GROUPS: Array<{ title: string; items: NavItem[] }> = [
  { title: 'Markets', items: [
    { id: 'crypto', label: 'Crypto Market', icon: BarChart3 },
    { id: 'deriv-market', label: 'Deriv Market', icon: Activity },
    { id: 'exchange-markets', label: 'Exchange Markets', icon: CandlestickChart },
  ] },
  { title: 'Signals & analysis', items: [
    { id: 'super', label: 'Super Signals', icon: Sparkles },
    { id: 'strategies', label: 'Trading Strategies', icon: ChartNoAxesCombined },
    { id: 'break-retest', label: 'Break & Retest', icon: Repeat2 },
    { id: 'orders', label: 'Pending Orders', icon: ListOrdered },
    { id: 'records', label: 'Signal Performance', icon: Activity },
    { id: 'bubble-history', label: 'Bubble History', icon: Archive },
  ] },
  { title: 'Personal AI & learning', items: [
    { id: 'personal-ai', label: 'My AI Companion', icon: BrainCircuit },
    { id: 'academy', label: 'Academy', icon: GraduationCap },
  ] },
  { title: 'Automated trading', items: [
    { id: 'connections', label: 'Account Connections', icon: Link2 },
    { id: 'binance', label: 'Binance Spot & Futures', icon: Bot },
    { id: 'okx', label: 'OKX Futures', icon: Activity },
    { id: 'mt5', label: 'MetaTrader 5', icon: Cable },
    { id: 'ctrader', label: 'cTrader', icon: Cable },
  ] },
  { title: 'Account & community', items: [
    { id: 'referrals', label: 'My Account', icon: UserRoundPlus },
    { id: 'earnings', label: 'Wallet & Earnings', icon: Wallet },
    { id: 'network', label: 'Referral Network', icon: Users },
    { id: 'smart-community', label: 'Smart Membership', icon: CreditCard },
    { id: 'alerts', label: 'Notifications & Service Health', icon: Bell },
  ] },
  { title: 'Owner tools', items: [
    { id: 'governance', label: 'Owners Centre', icon: Gavel, adminOnly: true },
    { id: 'marketing', label: 'Marketing Studio', icon: Megaphone, adminOnly: true },
    { id: 'finance', label: 'Finance Admin', icon: Landmark, adminOnly: true },
    { id: 'admin', label: 'Member Management', icon: Users, adminOnly: true },
  ] },
];

type Props = { view: View; isAdmin: boolean; onChange: (view: View) => void };

export function ViewNav({ view, isAdmin, onChange }: Props) {
  const [moreOpen, setMoreOpen] = useState(false);
  const accountViews: View[] = ['referrals', 'earnings', 'network'];
  const tradeViews: View[] = ['binance', 'ctrader', 'mt5', 'okx', 'orders', 'connections'];
  const marketViews: View[] = ['crypto', 'deriv-market', 'exchange-markets'];
  const primaryActive = (id: View) => id === 'referrals'
    ? accountViews.includes(view)
    : id === 'binance' ? tradeViews.includes(view)
      : id === 'crypto' ? marketViews.includes(view)
        : view === id;
  const moreItems = MORE_GROUPS.flatMap((group) => group.items).filter((item) => !item.adminOnly || isAdmin);
  const isMoreActive = moreItems.some((item) => item.id === view) && !PRIMARY.some((item) => primaryActive(item.id));

  const choose = (id: View) => {
    onChange(id);
    setMoreOpen(false);
  };

  return (
    <>
      <nav className="hidden w-full items-center gap-1 rounded-2xl border border-line/10 bg-surface/[0.035] p-1.5 lg:flex lg:w-auto" aria-label="Main navigation">
        {PRIMARY.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" onClick={() => choose(id)} aria-current={primaryActive(id) ? 'page' : undefined}
            className={`flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all duration-200 ${primaryActive(id) ? 'glow-ring bg-surface/[0.12] text-ink shadow-sm' : 'text-ink-2 hover:bg-surface/[0.07] hover:text-ink'}`}>
            <Icon className="h-4 w-4 shrink-0" /><span>{label}</span>
          </button>
        ))}
        <div className="relative">
          <button type="button" onClick={() => setMoreOpen((open) => !open)} aria-expanded={moreOpen}
            className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors ${isMoreActive || moreOpen ? 'bg-surface/[0.12] text-ink' : 'text-ink-2 hover:bg-surface/[0.07] hover:text-ink'}`}>
            <MoreHorizontal className="h-4 w-4" /> More <ChevronUp className={`h-3.5 w-3.5 transition-transform ${moreOpen ? '' : 'rotate-180'}`} />
          </button>
          {moreOpen && <div className="absolute left-0 top-full z-50 mt-2 max-h-[75vh] w-80 overflow-y-auto rounded-2xl border border-line/15 bg-canvas p-3 shadow-2xl">
            {MORE_GROUPS.map((group) => {
              const items = group.items.filter((item) => !item.adminOnly || isAdmin);
              return items.length ? <div key={group.title} className="mb-3 last:mb-0">
                <p className="px-2 pb-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-ink-3">{group.title}</p>
                <div className="grid gap-1">{items.map(({ id, label: itemLabel, icon: ItemIcon }) => (
                  <button key={id} type="button" onClick={() => choose(id)} className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-colors ${view === id ? 'bg-surface/[0.12] text-ink' : 'text-ink-2 hover:bg-surface/[0.07] hover:text-ink'}`}>
                    <ItemIcon className="h-4 w-4 shrink-0" />{itemLabel}
                  </button>
                ))}</div>
              </div> : null;
            })}
          </div>}
        </div>
      </nav>

      <nav className="fixed inset-x-0 bottom-0 z-[60] border-t border-line/15 bg-canvas/95 px-3 pb-[max(env(safe-area-inset-bottom),0.45rem)] pt-2 shadow-[0_-12px_36px_rgba(0,0,0,0.18)] backdrop-blur-xl lg:hidden" aria-label="Main navigation">
        <div className="mx-auto grid max-w-xl grid-cols-5 gap-1">
          {([
            { id: 'dashboard' as View, label: 'Home', icon: LayoutDashboard, active: view === 'dashboard' },
            { id: 'super' as View, label: 'Signals', icon: Sparkles, active: view === 'super' },
            { id: 'crypto' as View, label: 'Markets', icon: BarChart3, active: marketViews.includes(view) },
            { id: 'binance' as View, label: 'Automate', icon: Bot, active: tradeViews.includes(view) },
          ]).map(({ id, label, icon: Icon, active }) => (
            <button key={id} type="button" onClick={() => choose(id)} aria-current={active ? 'page' : undefined}
              className={`flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[10px] font-semibold transition-colors ${active ? 'text-accent' : 'text-ink-3'}`}>
              <span className={`flex h-8 w-10 items-center justify-center rounded-xl ${active ? 'bg-accent/10' : ''}`}><Icon className="h-[19px] w-[19px]" /></span>
              <span>{label}</span>
            </button>
          ))}
          <button type="button" onClick={() => setMoreOpen((open) => !open)} aria-expanded={moreOpen}
            className={`flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[10px] font-semibold ${isMoreActive || moreOpen ? 'text-accent' : 'text-ink-3'}`}>
            <span className={`flex h-8 w-10 items-center justify-center rounded-xl ${isMoreActive || moreOpen ? 'bg-accent/10' : ''}`}><MoreHorizontal className="h-[19px] w-[19px]" /></span>
            <span>Menu</span>
          </button>
        </div>
        {moreOpen && <div className="absolute inset-x-0 bottom-full mb-0 max-h-[78vh] overflow-y-auto border-t border-line/15 bg-canvas px-5 pb-5 pt-4 shadow-2xl">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <p className="text-base font-semibold text-ink">Explore SuperTech AI</p>
              <p className="mt-0.5 text-xs text-ink-3">All tools and account services</p>
            </div>
            <button type="button" onClick={() => setMoreOpen(false)} aria-label="Close menu" className="rounded-lg p-2 text-ink-2 hover:bg-surface/[0.08]"><X className="h-5 w-5" /></button>
          </div>
          {MORE_GROUPS.map((group) => {
            const items = group.items.filter((item) => !item.adminOnly || isAdmin);
            return items.length ? <section key={group.title} className="border-t border-line/10 py-3 first:border-t-0">
              <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-ink-3">{group.title}</p>
              <div className="grid gap-0.5">{items.map(({ id, label: itemLabel, icon: ItemIcon }) => (
                <button key={id} type="button" onClick={() => choose(id)} aria-current={view === id ? 'page' : undefined}
                  className={`flex min-h-12 w-full items-center gap-3 border-b border-line/[0.06] px-2 py-2.5 text-left text-sm transition-colors last:border-0 ${view === id ? 'text-accent' : 'text-ink-2 hover:text-ink'}`}>
                  <ItemIcon className="h-[18px] w-[18px] shrink-0" /><span className="flex-1">{itemLabel}</span>
                  <span className="text-ink-3">›</span>
                </button>
              ))}</div>
            </section> : null;
          })}
        </div>}
      </nav>
    </>
  );
}
