import { useState } from 'react';
import {
  Activity, BarChart3, Bell, Bot, Cable, ScanSearch, ChevronUp, BrainCircuit,
  GraduationCap, Gavel, Landmark, LayoutDashboard, Link2, ListOrdered,
  Megaphone, MoreHorizontal, Repeat2, Sparkles, Users, CreditCard,
  UserRoundPlus, X, Archive, Newspaper, Layers3, Menu,
} from 'lucide-react';

export type View = 'news' | 'personal-ai' | 'analysis' | 'dashboard' | 'ctrader' | 'super' | 'crypto' | 'deriv-market' | 'exchange-markets' | 'records' | 'orders' | 'alerts' | 'admin' | 'mt5' | 'referrals' | 'earnings' | 'finance' | 'binance' | 'okx' | 'network' | 'academy' | 'governance' | 'break-retest' | 'five-minute' | 'bubble-history' | 'options' | 'strategies' | 'marketing' | 'connections' | 'smart-community';

type NavItem = { id: View; label: string; mobileLabel?: string; icon: typeof LayoutDashboard; adminOnly?: boolean };

const PRIMARY: NavItem[] = [
  { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
  { id: 'super', label: 'Super Signals', icon: Sparkles },
  { id: 'crypto', label: 'Crypto Market', mobileLabel: 'Crypto', icon: BarChart3 },
  { id: 'deriv-market', label: 'Deriv Market', mobileLabel: 'Deriv', icon: Activity },
  { id: 'analysis', label: 'Analysis', mobileLabel: 'Analysis', icon: ScanSearch },
  { id: 'binance', label: 'Automated Trading', mobileLabel: 'Automate', icon: Bot },
  { id: 'referrals', label: 'Account', icon: UserRoundPlus },
];

const MORE_GROUPS: Array<{ title: string; items: NavItem[] }> = [
  { title: 'Markets & intelligence', items: [
    { id: 'crypto', label: 'Crypto Market', icon: BarChart3 },
    { id: 'deriv-market', label: 'Deriv Market & Charts', icon: Activity },
    { id: 'exchange-markets', label: 'Exchange Markets', icon: BarChart3 },
    { id: 'analysis', label: 'Market Analysis', icon: ScanSearch },
    { id: 'news', label: 'News & Economic Calendar', icon: Newspaper },
  ] },
  { title: 'Signals & strategies', items: [
    { id: 'strategies', label: 'Trading Strategies', icon: Layers3 },
    { id: 'break-retest', label: 'Break & Retest', icon: Repeat2 },
    { id: 'five-minute', label: 'Momentum Strategy', icon: Activity },
    { id: 'orders', label: 'Pending Orders', icon: ListOrdered },
    { id: 'records', label: 'Signal History', icon: Archive },
    { id: 'bubble-history', label: 'Signal Bubble History', icon: Archive },
    { id: 'options', label: 'Deriv Options Trader', icon: Bot },
    { id: 'academy', label: 'Trading Academy', icon: GraduationCap },
  ] },
  { title: 'Automation & connections', items: [
    { id: 'binance', label: 'Automated Trading', icon: Bot },
    { id: 'connections', label: 'Connect Deriv Account', icon: Link2 },
    { id: 'ctrader', label: 'Connect cTrader', icon: Cable },
    { id: 'mt5', label: 'Connect MetaTrader 5', icon: Cable },
    { id: 'okx', label: 'OKX Futures', icon: Activity },
  ] },
  { title: 'Your AI workspace', items: [
    { id: 'personal-ai', label: 'My AI Companion', icon: BrainCircuit },
  ] },
  { title: 'Account & community', items: [
    { id: 'alerts', label: 'Alerts & Service Health', icon: Bell },
    { id: 'earnings', label: 'Earnings & Wallet', icon: CreditCard },
    { id: 'network', label: 'My Network', icon: Users },
    { id: 'referrals', label: 'Referrals', icon: UserRoundPlus },
    { id: 'smart-community', label: 'Membership', icon: CreditCard },
  ] },
  { title: 'Owner tools', items: [
    { id: 'governance', label: 'Owners Centre', icon: Gavel, adminOnly: true },
    { id: 'marketing', label: 'Marketing Studio', icon: Megaphone, adminOnly: true },
    { id: 'finance', label: 'Finance & Payouts', icon: Landmark, adminOnly: true },
    { id: 'admin', label: 'Member Approvals', icon: Users, adminOnly: true },
  ] },
];
type Props = { view: View; isAdmin: boolean; onChange: (view: View) => void };

export function ViewNav({ view, isAdmin, onChange }: Props) {
  const [moreOpen, setMoreOpen] = useState(false);
  const accountViews: View[] = ['referrals', 'earnings', 'network'];
  const tradeViews: View[] = ['binance', 'ctrader', 'mt5', 'okx', 'orders'];
  const primaryActive = (id: View) => id === 'referrals'
    ? accountViews.includes(view)
    : id === 'binance' ? tradeViews.includes(view) : view === id;
  const moreItems = MORE_GROUPS.flatMap((group) => group.items).filter((item) => !item.adminOnly || isAdmin);
  const isMoreActive = moreItems.some((item) => item.id === view) && !PRIMARY.some((item) => primaryActive(item.id));

  const choose = (id: View) => {
    onChange(id);
    setMoreOpen(false);
  };

  return (
    <>
      <nav className="hidden w-full min-w-0 grid-cols-4 gap-2 rounded-2xl border border-line/10 bg-surface/[0.035] p-2 lg:grid 2xl:grid-cols-8" aria-label="Main navigation">
        {PRIMARY.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" onClick={() => choose(id)} aria-current={primaryActive(id) ? 'page' : undefined}
            className={`flex min-h-[68px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-center text-[11px] font-semibold leading-tight transition-all duration-200 ${primaryActive(id) ? 'glow-ring bg-surface/[0.12] text-ink shadow-sm' : 'text-ink-2 hover:bg-surface/[0.07] hover:text-ink'}`}>
            <Icon className="h-5 w-5 shrink-0" /><span className="min-w-0 max-w-full whitespace-normal break-words [overflow-wrap:anywhere]">{label}</span>
          </button>
        ))}
        <div className="relative">
          <button type="button" onClick={() => setMoreOpen((open) => !open)} aria-expanded={moreOpen}
            className={`flex min-h-[68px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-center text-[11px] font-semibold leading-tight transition-colors ${isMoreActive || moreOpen ? 'bg-surface/[0.12] text-ink' : 'text-ink-2 hover:bg-surface/[0.07] hover:text-ink'}`}>
            <MoreHorizontal className="h-5 w-5" /><span className="min-w-0 max-w-full whitespace-normal break-words [overflow-wrap:anywhere]">All services</span> <ChevronUp className={`h-3.5 w-3.5 transition-transform ${moreOpen ? '' : 'rotate-180'}`} />
          </button>
          {moreOpen && <div className="absolute right-0 top-full z-50 mt-2 w-80 max-h-[75vh] overflow-y-auto rounded-2xl border border-line/15 bg-canvas p-3 shadow-2xl">
            {MORE_GROUPS.map((group) => {
              const items = group.items.filter((item) => !item.adminOnly || isAdmin);
              return items.length ? <div key={group.title} className="mb-3 last:mb-0">
                <p className="px-2 pb-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-ink-3">{group.title}</p>
                <div className="grid gap-1">{items.map(({ id, label: itemLabel, icon: ItemIcon }) => (
                  <button key={id} type="button" onClick={() => choose(id)} className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-colors ${view === id ? 'bg-surface/[0.12] text-ink' : 'text-ink-2 hover:bg-surface/[0.07] hover:text-ink'}`}>
                    <ItemIcon className="h-4 w-4 shrink-0" /><span className="min-w-0 break-words leading-snug [overflow-wrap:anywhere]">{itemLabel}</span>
                  </button>
                ))}</div>
              </div> : null;
            })}
          </div>}
        </div>
      </nav>

      <nav className="fixed inset-x-0 bottom-0 z-[60] border-t border-line/15 bg-canvas/95 px-2 pb-[max(env(safe-area-inset-bottom),0.45rem)] pt-2 shadow-[0_-12px_36px_rgba(0,0,0,0.18)] backdrop-blur-xl lg:hidden" aria-label="Main navigation">
        <div className="mx-auto grid max-w-2xl grid-cols-6 gap-1">
          {([
            { id: 'dashboard' as View, label: 'Home', icon: LayoutDashboard, active: view === 'dashboard' },
            { id: 'super' as View, label: 'Super Signals', icon: Sparkles, active: view === 'super' },
            { id: 'crypto' as View, label: 'Crypto', icon: BarChart3, active: view === 'crypto' },
            { id: 'deriv-market' as View, label: 'Deriv', icon: Activity, active: view === 'deriv-market' },
            { id: 'analysis' as View, label: 'Market Analysis', icon: ScanSearch, active: view === 'analysis' },
          ]).map(({ id, label, icon: Icon, active }) => (
            <button key={id} type="button" onClick={() => choose(id)} aria-current={active ? 'page' : undefined}
              className={`flex min-w-0 flex-col items-center justify-start gap-0.5 rounded-xl px-0.5 py-1 text-[10px] font-semibold transition-colors ${active ? 'text-accent' : 'text-ink-3'}`}>
              <span className={`flex h-7 w-full shrink-0 items-center justify-center rounded-xl ${active ? 'bg-accent/10' : ''}`}><Icon className="h-[21px] w-[21px]" strokeWidth={1.8}/></span>
              <span className="flex min-h-7 w-full items-center justify-center whitespace-normal break-words px-0.5 text-center text-[10px] leading-[1.05]">{label}</span>
            </button>
          ))}
          <button type="button" onClick={() => setMoreOpen((open) => !open)} aria-expanded={moreOpen}
            className={`flex min-w-0 flex-col items-center justify-start gap-0.5 rounded-xl px-0.5 py-1 text-[10px] font-semibold ${isMoreActive || moreOpen ? 'text-accent' : 'text-ink-3'}`}>
            <span className={`flex h-7 w-full shrink-0 items-center justify-center rounded-xl ${isMoreActive || moreOpen ? 'bg-accent/10' : ''}`}><Menu className="h-[21px] w-[21px]" strokeWidth={1.8}/></span>
            <span className="flex min-h-7 items-center justify-center text-center text-[10px] leading-tight">Menu</span>
          </button>
        </div>
      </nav>
      {moreOpen && <section className="fixed inset-x-0 top-0 bottom-[calc(4.65rem+env(safe-area-inset-bottom))] z-[55] overflow-y-auto border-b border-line/15 bg-canvas px-5 pb-6 pt-[max(env(safe-area-inset-top),1.25rem)] shadow-2xl lg:hidden" aria-label="All SuperTech AI sections">
        <div className="mb-6 flex items-center justify-between gap-3 border-b border-line/15 pb-4">
          <div><p className="text-[10px] font-bold uppercase tracking-[.22em] text-accent">SuperTech AI</p><h2 className="mt-1 text-xl font-semibold text-ink">Explore</h2><p className="mt-1 text-xs text-ink-3">Every tool, clearly organised in one place</p></div>
          <button type="button" onClick={() => setMoreOpen(false)} aria-label="Close menu" className="rounded-full border border-line/15 p-2.5 text-ink-2 hover:bg-surface/[.08]"><X className="h-5 w-5"/></button>
        </div>
        {MORE_GROUPS.map((group) => {
          const items = group.items.filter((item) => !item.adminOnly || isAdmin);
          return items.length ? <div key={group.title} className="mb-6 last:mb-0">
            <p className="mb-2 px-1 text-[10px] font-bold uppercase tracking-[.18em] text-ink-3">{group.title}</p>
            <div className="divide-y divide-line/10 border-y border-line/10">
              {items.map(({ id, label: itemLabel, icon: ItemIcon }) => (
                <button key={id} type="button" onClick={() => choose(id)} aria-current={view === id ? 'page' : undefined}
                  className={`flex min-h-[54px] w-full items-center gap-4 px-1 py-3 text-left transition-colors ${view === id ? 'text-accent' : 'text-ink hover:text-accent'}`}>
                  <ItemIcon className="h-5 w-5 shrink-0 opacity-80" strokeWidth={1.8}/>
                  <span className="min-w-0 flex-1 text-[15px] leading-snug">{itemLabel}</span>
                  <span className="text-ink-3">›</span>
                </button>
              ))}
            </div>
          </div> : null;
        })}
      </section>}
    </>
  );
}
