import {
  Activity, BellRing, Bot, Cable, ScanSearch, BrainCircuit,
  GraduationCap, Gavel, Landmark, LayoutDashboard, ListOrdered, Megaphone,
  Repeat2, Sparkles, Archive, Newspaper,
  Layers3, House, ChartNoAxesCombined, UserRound, PlugZap, Wallet, UsersRound,
  Shield, RadioTower, Video, ChartCandlestick, Gauge, Settings2, Coins, History,
  SlidersHorizontal, Trophy,
} from 'lucide-react';

export type View = 'news' | 'personal-ai' | 'analysis' | 'dashboard' | 'ctrader' | 'super' | 'crypto' | 'deriv-market' | 'exchange-markets' | 'records' | 'orders' | 'alerts' | 'admin' | 'mt5' | 'referrals' | 'earnings' | 'finance' | 'binance' | 'okx' | 'network' | 'academy' | 'governance' | 'break-retest' | 'five-minute' | 'bubble-history' | 'options' | 'strategies' | 'connect' | 'marketing' | 'connections' | 'smart-community' | 'trade-challenge';

type NavItem = { id: View; label: string; icon: typeof LayoutDashboard; adminOnly?: boolean };

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Home', icon: House },
  { id: 'trade-challenge', label: 'Challenge Centre', icon: Trophy },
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
  { id: 'connect', label: 'Connect', icon: Video },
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
  const accountViews: View[] = ['referrals', 'earnings', 'network'];
  const tradeViews: View[] = ['binance', 'ctrader', 'mt5', 'okx', 'orders'];
  const visibleItems = NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin);
  const isActive = (id: View) => id === 'referrals'
    ? accountViews.includes(view)
    : id === 'binance' ? tradeViews.includes(view) : view === id;

  return (
    <>
      <nav className="hidden w-full min-w-0 grid-cols-4 gap-2 rounded-2xl border border-line/10 bg-surface/[0.035] p-2 lg:grid xl:grid-cols-6 2xl:grid-cols-8" aria-label="Main navigation">
        {visibleItems.map(({ id, label, icon: Icon }) => {
          const active = isActive(id);
          const isChallenge = id === 'trade-challenge';
          return (
            <button key={id} type="button" onClick={() => onChange(id)} aria-current={active ? 'page' : undefined}
              aria-label={label} title={label} data-testid={isChallenge ? 'desktop-challenge-centre' : undefined}
              className={`flex min-h-[76px] min-w-0 flex-col items-center justify-center gap-2 rounded-xl px-2 py-2 text-center text-[11px] font-semibold leading-tight transition-all duration-200 ${isChallenge ? (active ? 'border border-amber-300/70 bg-gradient-to-br from-amber-300 to-yellow-500 text-slate-950 shadow-[0_0_20px_rgba(245,190,65,.28)]' : 'border border-amber-300/30 bg-amber-300/[.07] text-amber-200 hover:bg-amber-300/[.14]') : (active ? 'glow-ring bg-surface/[0.12] text-ink shadow-sm' : 'text-ink-2 hover:bg-surface/[0.07] hover:text-ink')}`}>
              <Icon className="h-5 w-5 shrink-0" strokeWidth={active ? 2.15 : 1.7} />
              <span className="min-w-0 max-w-full whitespace-normal break-words [overflow-wrap:anywhere]">{label}</span>
            </button>
          );
        })}
      </nav>

      <nav className="relative z-10 mx-0 w-full rounded-2xl border border-accent/25 bg-canvas/92 p-2 pt-3 shadow-[0_8px_28px_rgba(0,0,0,0.18),0_0_24px_-12px_rgb(var(--accent)/.45)] backdrop-blur-2xl ring-1 ring-white/[0.045] lg:hidden" aria-label="Main navigation">
        <button type="button" onClick={() => onChange('trade-challenge')} aria-current={view === 'trade-challenge' ? 'page' : undefined}
          aria-label="Open Challenge Centre" data-testid="mobile-challenge-centre"
          className={`mb-2 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-extrabold tracking-wide transition-all ${view === 'trade-challenge' ? 'border-amber-300/70 bg-gradient-to-r from-amber-300 to-yellow-500 text-slate-950 shadow-[0_0_20px_rgba(245,190,65,.28)]' : 'border-amber-300/35 bg-amber-300/[.09] text-amber-200 hover:bg-amber-300/[.16]'}`}>
          <Trophy className="h-5 w-5" /> Challenge Centre <span className="text-[10px] font-semibold opacity-75">· 11 challenges</span>
        </button>
        <div className="relative mx-auto max-w-2xl">
          <div className="mobile-nav-rail flex snap-x snap-mandatory items-stretch gap-1.5 overflow-x-auto overscroll-x-contain px-2 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" style={{ WebkitOverflowScrolling: 'touch' }}>
            {visibleItems.filter(({ id }) => id !== 'trade-challenge').map(({ id, label, icon: Icon }) => {
              const active = isActive(id);
              return (
                <button key={id} type="button" onClick={() => onChange(id)} aria-current={active ? 'page' : undefined}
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
