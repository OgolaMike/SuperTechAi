import { useState } from 'react';
import {
  Activity, BarChart3, Bell, Bot, Cable, ScanSearch, ChevronUp, BrainCircuit,
  GraduationCap, Gavel, Landmark, LayoutDashboard, Link2, ListOrdered,
  Megaphone, MoreHorizontal, Repeat2, Sparkles, Users, CreditCard,
  UserRoundPlus, Archive, Newspaper, Layers3, House, ChartNoAxesCombined,
  UserRound, PlugZap, BellRing, Wallet, UsersRound, Shield,
  RadioTower, ChartCandlestick, Gauge, Settings2, Coins, History, SlidersHorizontal,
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
const MOBILE_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Home', icon: House },
  { id: 'super', label: 'Super Signals', icon: Sparkles },
  { id: 'crypto', label: 'Crypto', icon: ChartNoAxesCombined },
  { id: 'deriv-market', label: 'Deriv', icon: Activity },
  { id: 'analysis', label: 'Analysis', icon: ScanSearch },
  { id: 'binance', label: 'Automate', icon: Bot },
  { id: 'referrals', label: 'Account', icon: UserRound },
  { id: 'news', label: 'News', icon: Newspaper },
  { id: 'exchange-markets', label: 'Exchanges', icon: ChartCandlestick },
  { id: 'strategies', label: 'Strategies', icon: Layers3 },
  { id: 'break-retest', label: 'Break & Retest', icon: Repeat2 },
  { id: 'five-minute', label: 'Momentum', icon: Gauge },
  { id: 'orders', label: 'Orders', icon: ListOrdered },
  { id: 'records', label: 'History', icon: Archive },
  { id: 'bubble-history', label: 'Bubble History', icon: History },
  { id: 'academy', label: 'Academy', icon: GraduationCap },
  { id: 'options', label: 'Options', icon: SlidersHorizontal },
  { id: 'connections', label: 'Connections', icon: PlugZap },
  { id: 'ctrader', label: 'cTrader', icon: Cable },
  { id: 'mt5', label: 'MetaTrader', icon: Settings2 },
  { id: 'okx', label: 'OKX', icon: Coins },
  { id: 'personal-ai', label: 'AI Companion', icon: BrainCircuit },
  { id: 'alerts', label: 'Alerts', icon: BellRing },
  { id: 'earnings', label: 'Wallet', icon: Wallet },
  { id: 'network', label: 'Network', icon: UsersRound },
  { id: 'smart-community', label: 'Membership', icon: Shield },
  { id: 'governance', label: 'Owners', icon: Gavel, adminOnly: true },
  { id: 'marketing', label: 'Marketing', icon: Megaphone, adminOnly: true },
  { id: 'finance', label: 'Finance', icon: Landmark, adminOnly: true },
  { id: 'admin', label: 'Approvals', icon: RadioTower, adminOnly: true },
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

      <nav className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+0.55rem)] z-[60] rounded-2xl border border-accent/25 bg-canvas/92 p-2 pt-3 shadow-[0_0_0_1px_rgba(255,255,255,0.035),0_-8px_30px_rgba(0,0,0,0.22),0_0_28px_-12px_rgb(var(--accent)/.55)] backdrop-blur-2xl ring-1 ring-white/[0.045] lg:hidden" aria-label="Main navigation">
        <div className="relative mx-auto max-w-2xl">
          <div className="mobile-nav-rail flex snap-x snap-mandatory items-stretch gap-1.5 overflow-x-auto overscroll-x-contain px-2 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" style={{ WebkitOverflowScrolling: 'touch' }}>
            {MOBILE_ITEMS.filter((item) => !item.adminOnly || isAdmin).map(({ id, label, icon: Icon }) => {
              const active = id === 'referrals'
                ? accountViews.includes(view)
                : id === 'binance' ? tradeViews.includes(view) : view === id;
              return (
                <button key={id} type="button" onClick={() => choose(id)} aria-current={active ? 'page' : undefined}
                  aria-label={label} title={label}
                  className={`flex w-[76px] shrink-0 snap-center flex-col items-center justify-start gap-1 rounded-xl px-1.5 py-1.5 text-[10px] font-semibold transition-all duration-200 ${active ? 'text-accent' : 'text-ink-3 hover:text-ink-2'}`}>
                  <span className={`flex h-9 w-11 items-center justify-center rounded-xl transition-all ${active ? 'border border-accent/45 bg-accent/12 shadow-[0_0_8px_rgb(var(--accent)/.28),0_0_22px_-6px_rgb(var(--accent)/.9),inset_0_0_12px_rgb(var(--accent)/.12)]' : 'border border-transparent bg-surface/[0.035]'}`}>
                    <Icon className="h-[21px] w-[21px]" strokeWidth={active ? 2.15 : 1.7}/>
                  </span>
                  <span className="min-h-7 w-full text-center leading-[1.05]">{label}</span>
                </button>
              );
            })}
          </div>
          <div className="pointer-events-none absolute inset-y-0 left-0 w-2 bg-gradient-to-r from-canvas/70 to-transparent" />
          <div className="pointer-events-none absolute inset-y-0 right-0 w-2 bg-gradient-to-l from-canvas/70 to-transparent" />
        </div>
      </nav>

    </>
  );
}
