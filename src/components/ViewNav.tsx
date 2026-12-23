import {
  Activity,
  ArrowLeftRight,
  Bitcoin,
  BellRing,
  BookOpen,
  Orbit,
  AudioLines,
  Award,
  Globe2,
  Bot,
  BrainCircuit,
  Cable,
  ChartCandlestick,
  ChartNoAxesCombined,
  Coins,
  Gavel,
  Gauge,
  GraduationCap,
  History,
  House,
  Landmark,
  Layers3,
  ListOrdered,
  Megaphone,
  Newspaper,
  PlugZap,
  RadioTower,
  Repeat2,
  ScanSearch,
  Settings2,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Trophy,
  TrendingUp,
  UserRound,
  UsersRound,
  Wallet,
  Video,
} from 'lucide-react';

export type View = 'news' | 'automate' | 'personal-ai' | 'analysis' | 'dashboard' | 'ctrader' | 'super' | 'crypto' | 'deriv-market' | 'exchange-markets' | 'records' | 'orders' | 'alerts' | 'admin' | 'mt5' | 'referrals' | 'earnings' | 'finance' | 'binance' | 'okx' | 'network' | 'academy' | 'governance' | 'break-retest' | 'five-minute' | 'bubble-history' | 'options' | 'strategies' | 'connect' | 'marketing' | 'connections' | 'smart-community' | 'trade-challenge' | 'backtest' | 'account-analysis' | 'strategy-studio' | 'trading-universe' | 'voice-workspace' | 'certification' | 'market-globe';

type NavItem = { id: View; label: string; icon: typeof House; adminOnly?: boolean };

// Every destination has its own vector symbol. Keep this list one-to-one:
// never reuse an icon for a second navigation item.
const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Home', icon: House },
  { id: 'trade-challenge', label: 'Challenge Centre', icon: Trophy },
  { id: 'super', label: 'Super Signals', icon: Sparkles },
  { id: 'backtest', label: 'Backtest', icon: ChartNoAxesCombined },
  { id: 'account-analysis', label: 'Account Analysis', icon: TrendingUp },
  { id: 'records', label: 'Simple Signals', icon: ChartCandlestick },
  { id: 'crypto', label: 'Crypto', icon: Bitcoin },
  { id: 'deriv-market', label: 'Deriv', icon: Activity },
  { id: 'analysis', label: 'Analysis', icon: ScanSearch },
  { id: 'automate', label: 'Automate', icon: Bot },
  { id: 'referrals', label: 'Account', icon: UserRound },
  { id: 'news', label: 'News', icon: Newspaper },
  { id: 'exchange-markets', label: 'Exchanges', icon: ArrowLeftRight },
  { id: 'strategies', label: 'Strategies', icon: Layers3 },
  { id: 'strategy-studio', label: 'Strategy Studio', icon: BookOpen },
  { id: 'trading-universe', label: 'My Universe', icon: Orbit },
  { id: 'voice-workspace', label: 'Voice Workspace', icon: AudioLines },
  { id: 'certification', label: 'Certification', icon: Award },
  { id: 'market-globe', label: 'Market Globe', icon: Globe2 },
  { id: 'break-retest', label: 'Break & Retest', icon: Repeat2 },
  { id: 'five-minute', label: 'Momentum', icon: Gauge },
  { id: 'orders', label: 'Orders', icon: ListOrdered },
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
    : id === 'automate' ? ['automate', ...tradeViews].includes(view) : view === id;

  return (
    <>
      <nav className="hidden w-full min-w-0 grid-cols-4 gap-2 rounded-2xl border border-line/10 bg-surface/[0.035] p-2 lg:grid xl:grid-cols-6 2xl:grid-cols-8" aria-label="Main navigation">
        {visibleItems.map(({ id, label, icon: Icon }) => {
          const active = isActive(id);
          const isChallenge = id === 'trade-challenge';
          return (
            <button key={id} type="button" onClick={() => onChange(id)} aria-current={active ? 'page' : undefined}
              aria-label={label} title={label} data-testid={isChallenge ? 'desktop-challenge-centre' : undefined}
              className={`group flex min-h-[76px] min-w-0 flex-col items-center justify-center gap-2 rounded-xl border border-transparent px-2 py-2 text-center text-[11px] font-semibold leading-tight transition-all duration-200 ${isChallenge ? (active ? 'border-amber-300/70 bg-gradient-to-br from-amber-300 to-yellow-500 text-slate-950 shadow-[0_0_20px_rgba(245,190,65,.28)]' : 'border-amber-300/30 bg-amber-300/[.07] text-amber-200 hover:bg-amber-300/[.14]') : (active ? 'glow-ring border-accent/30 bg-surface/[0.12] text-ink shadow-sm' : 'text-ink-2 hover:border-accent/20 hover:bg-surface/[0.07] hover:text-ink')}`}>
              <span className={`flex h-9 w-9 items-center justify-center rounded-xl transition-all duration-200 ${active ? 'bg-accent/10 shadow-[0_0_18px_rgb(var(--accent)/.22)]' : 'bg-surface/[0.035] group-hover:bg-accent/[0.08]'}`}>
                <Icon aria-hidden="true" className="h-6 w-6 shrink-0" strokeWidth={active ? 2.1 : 1.75} />
              </span>
              <span className="min-w-0 max-w-full whitespace-normal break-words [overflow-wrap:anywhere]">{label}</span>
            </button>
          );
        })}
      </nav>

      <nav className="relative z-10 mx-0 w-full rounded-2xl border border-accent/25 bg-canvas/92 p-2 pt-3 shadow-[0_8px_28px_rgba(0,0,0,0.18),0_0_24px_-12px_rgb(var(--accent)/.45)] backdrop-blur-2xl ring-1 ring-white/[0.045] lg:hidden" aria-label="Main navigation">
        <div className="relative mx-auto max-w-2xl">
          <div className="mobile-nav-rail flex snap-x snap-mandatory items-stretch gap-1.5 overflow-x-auto overscroll-x-contain px-2 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" style={{ WebkitOverflowScrolling: 'touch' }}>
            {visibleItems.map(({ id, label, icon: Icon }) => {
              const active = isActive(id);
              return (
                <button key={id} type="button" onClick={() => onChange(id)} aria-current={active ? 'page' : undefined}
                  aria-label={label} title={label} data-testid={id === 'trade-challenge' ? 'mobile-challenge-centre' : undefined}
                  className={`group flex w-[76px] shrink-0 snap-center flex-col items-center justify-start gap-1 rounded-xl px-1.5 py-1.5 text-[10px] font-semibold transition-all duration-200 ${active ? 'text-accent' : 'text-ink-3 hover:text-ink-2'}`}>
                  <span className={`flex h-10 w-11 items-center justify-center rounded-xl transition-all duration-200 ${active ? 'border border-accent/45 bg-accent/12 shadow-[0_0_8px_rgb(var(--accent)/.28),0_0_22px_-6px_rgb(var(--accent)/.9),inset_0_0_12px_rgb(var(--accent)/.12)]' : 'border border-transparent bg-surface/[0.035] group-hover:border-accent/20 group-hover:bg-accent/[0.06]'}`}>
                    <Icon aria-hidden="true" className="h-[23px] w-[23px]" strokeWidth={active ? 2.1 : 1.75} />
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
