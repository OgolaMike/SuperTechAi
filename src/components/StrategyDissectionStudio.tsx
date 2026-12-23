import { useEffect, useMemo, useState } from 'react';
import {
  BookOpen, CheckCircle2, ChevronRight, ClipboardCheck, ShieldCheck,
  Target, TrendingUp, XCircle,
} from 'lucide-react';

type LessonTab = 'logic' | 'entry' | 'risk' | 'failure';
type Strategy = {
  id: string;
  number: string;
  name: string;
  subtitle: string;
  direction: string;
  timeframe: string;
  logic: string[];
  entry: string[];
  risk: string[];
  failure: string[];
  checklist: string[];
};

const STRATEGIES: Strategy[] = [
  {
    id: 'break-retest', number: '01', name: 'Break & Retest',
    subtitle: 'Trade a level after the market proves it can hold from the other side.',
    direction: 'BUY after resistance becomes support · SELL after support becomes resistance',
    timeframe: 'Use the timeframe selected by the strategy or your own plan.',
    logic: ['Identify a meaningful support or resistance level.', 'Wait for a completed candle to close beyond the level.', 'Allow price to return and test the broken level from the other side.'],
    entry: ['BUY: former resistance is tested as support and shows rejection.', 'SELL: former support is tested as resistance and shows rejection.', 'Wait for the strategy’s confirming candle close before treating the setup as confirmed.'],
    risk: ['Mark the invalidation point beyond the retest structure.', 'Calculate the cash risk before choosing position size.', 'Do not widen the stop simply to keep a trade open.'],
    failure: ['Price closes back through the broken level.', 'The retest never occurs; do not chase an extended move.', 'The apparent break is only a wick and has no confirming close.'],
    checklist: ['A clear level is marked', 'A candle closed beyond the level', 'Price returned to retest the level', 'Rejection and confirmation are present', 'Invalidation and cash risk are defined'],
  },
  {
    id: 'triple-bottom', number: '02', name: 'Triple Bottom',
    subtitle: 'Study repeated tests of a support zone before considering a bullish setup.',
    direction: 'Potential BUY setup',
    timeframe: 'Use confirmed swing points; allow confirmation delay.',
    logic: ['Locate a support zone where price has already formed two confirmed swing lows.', 'Check whether the lows are reasonably aligned around the same zone.', 'Watch for a third return to that zone.'],
    entry: ['Treat the third test as an area to investigate, not an automatic entry.', 'Look for the strategy’s qualifying reaction before planning an order.', 'Record the exact evidence that makes the third test different from the first two.'],
    risk: ['The documented pattern places protection beyond the opposite edge of the support zone.', 'The planned target reference is 3R, not a guaranteed outcome.', 'Confirm that the potential reward justifies the actual cash risk.'],
    failure: ['Support breaks decisively.', 'The three lows do not form a coherent zone.', 'The third test has no qualifying reaction.'],
    checklist: ['Two confirmed swing lows are visible', 'The lows define a coherent support zone', 'Price has returned for a third test', 'A qualifying reaction is documented', 'Stop and 3R reference are reviewed'],
  },
  {
    id: 'triple-top', number: '03', name: 'Triple Top',
    subtitle: 'Study repeated tests of a resistance zone before considering a bearish setup.',
    direction: 'Potential SELL setup',
    timeframe: 'Use confirmed swing points; allow confirmation delay.',
    logic: ['Locate resistance where price has already formed two confirmed swing highs.', 'Check whether the highs are reasonably aligned around the same zone.', 'Watch for a third return to that zone.'],
    entry: ['Treat the third test as an area to investigate, not an automatic entry.', 'Look for the strategy’s qualifying rejection before planning an order.', 'Record the evidence supporting the bearish idea.'],
    risk: ['The documented pattern places protection beyond the opposite edge of the resistance zone.', 'The planned target reference is 3R, not a guaranteed outcome.', 'Confirm that the potential reward justifies the actual cash risk.'],
    failure: ['Resistance breaks decisively.', 'The three highs do not form a coherent zone.', 'The third test has no qualifying rejection.'],
    checklist: ['Two confirmed swing highs are visible', 'The highs define a coherent resistance zone', 'Price has returned for a third test', 'A qualifying rejection is documented', 'Stop and 3R reference are reviewed'],
  },
  {
    id: 'market-structure-sar', number: '04', name: 'Market Structure SAR',
    subtitle: 'Combine confirmed swing structure with a completed-candle Parabolic SAR flip.',
    direction: 'BUY: higher highs and higher lows · SELL: lower lows and lower highs',
    timeframe: 'M30 strategy',
    logic: ['BUY structure requires two confirmed rising swing highs and two rising swing lows.', 'SELL structure requires two confirmed falling swing lows and two falling swing highs.', 'Swing points need two candles to confirm, so the setup can be delayed.'],
    entry: ['BUY: Parabolic SAR flips below price on a completed candle.', 'SELL: Parabolic SAR flips above price on a completed candle.', 'Structure and SAR must agree before the setup is considered.'],
    risk: ['The documented initial protection reference is 2 × ATR(14).', 'The trailing reference combines SAR with a 1.5 × ATR buffer.', 'These are strategy references; verify actual broker contract and execution risk.'],
    failure: ['Swing structure no longer supports the direction.', 'SAR does not flip on a completed candle.', 'The setup is based on an unconfirmed swing point.'],
    checklist: ['Required swing structure is confirmed', 'Swing points have completed their confirmation delay', 'SAR flip is on a completed candle', 'Structure and SAR agree', 'ATR-based protection is reviewed'],
  },
  {
    id: 'wick-intelligence', number: '05', name: '3H Wick Intelligence',
    subtitle: 'A wick-rejection setup that requires confirmation from a fresh Unified Signal.',
    direction: 'Bullish lower-wick rejection: BUY · Bearish upper-wick rejection: SELL',
    timeframe: 'H4 Bollinger reference · three-hour strategy holding window',
    logic: ['Inspect a completed candle for a qualifying lower- or upper-wick rejection.', 'A bullish lower wick can qualify a BUY; a bearish upper wick can qualify a SELL.', 'The same asset must have a fresh Unified Signal in the same direction.'],
    entry: ['Do not treat the wick alone as authorisation.', 'Confirm that the Unified Signal is fresh and directionally aligned.', 'Keep manual trades separate from this strategy.'],
    risk: ['Initial protection reference uses H4 Bollinger Bands (20, 2.5).', 'The documented trailing reference activates at +0.7% and advances in +0.5% steps.', 'The strategy has a three-hour maximum holding time from actual execution.'],
    failure: ['The candle is not a completed qualifying rejection.', 'The Unified Signal is stale or points in the opposite direction.', 'The three-hour holding window has elapsed.'],
    checklist: ['Completed candle shows qualifying wick rejection', 'Fresh Unified Signal confirms the same direction', 'H4 Bollinger protection reference is checked', 'Trailing activation and step rules are understood', 'Three-hour holding limit is recorded'],
  },
];

const STORAGE_KEY = 'supertech-strategy-studio-v1';
const TABS: { id: LessonTab; label: string; icon: typeof BookOpen }[] = [
  { id: 'logic', label: 'How it works', icon: BookOpen },
  { id: 'entry', label: 'Entry rules', icon: Target },
  { id: 'risk', label: 'Risk plan', icon: ShieldCheck },
  { id: 'failure', label: 'Failure conditions', icon: XCircle },
];

type SavedState = Record<string, { checked: string[]; note: string }>;

function loadSaved(): SavedState {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}');
    return parsed && typeof parsed === 'object' ? parsed as SavedState : {};
  } catch {
    return {};
  }
}

export function StrategyDissectionStudio() {
  const [activeId, setActiveId] = useState(STRATEGIES[0].id);
  const [tab, setTab] = useState<LessonTab>('logic');
  const [saved, setSaved] = useState<SavedState>(loadSaved);
  const [capital, setCapital] = useState('1000');
  const [riskPercent, setRiskPercent] = useState('1');
  const strategy = STRATEGIES.find((item) => item.id === activeId) ?? STRATEGIES[0];
  const progress = saved[activeId] ?? { checked: [], note: '' };
  const riskBudget = useMemo(() => {
    const amount = Number(capital);
    const percent = Number(riskPercent);
    if (!Number.isFinite(amount) || !Number.isFinite(percent) || amount <= 0 || percent <= 0 || percent > 100) return null;
    return amount * percent / 100;
  }, [capital, riskPercent]);

  useEffect(() => {
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(saved)); } catch { /* Local save is best effort. */ }
  }, [saved]);

  const toggleCheck = (item: string) => setSaved((current) => {
    const existing = current[activeId] ?? { checked: [], note: '' };
    const checked = existing.checked.includes(item)
      ? existing.checked.filter((value) => value !== item)
      : [...existing.checked, item];
    return { ...current, [activeId]: { ...existing, checked } };
  });
  const updateNote = (note: string) => setSaved((current) => ({
    ...current,
    [activeId]: { ...(current[activeId] ?? { checked: [] }), note },
  }));
  const sections = tab === 'logic' ? strategy.logic : tab === 'entry' ? strategy.entry : tab === 'risk' ? strategy.risk : strategy.failure;
  const completed = progress.checked.length;

  return (
    <section className="mt-8 space-y-6" data-testid="strategy-dissection-studio">
      <header className="relative overflow-hidden rounded-3xl border border-accent/25 bg-gradient-to-br from-accent/[0.14] via-surface/[0.04] to-sky-500/[0.06] p-5 sm:p-7">
        <div className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full bg-accent/10 blur-3xl" />
        <div className="relative">
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-accent"><BookOpen className="h-4 w-4" /> Learn the method · prove your understanding</p>
          <h1 className="mt-2 text-3xl font-black tracking-tight text-ink sm:text-4xl">Strategy Dissection Studio</h1>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-2">Take each SuperTech strategy apart, understand its evidence, entry conditions, risk references and failure points, then record your own practice checklist. This studio teaches the documented rules; it does not generate or execute trades.</p>
        </div>
      </header>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {STRATEGIES.map((item) => {
          const done = saved[item.id]?.checked.length ?? 0;
          const selected = activeId === item.id;
          return (
            <button key={item.id} type="button" onClick={() => { setActiveId(item.id); setTab('logic'); }}
              aria-pressed={selected}
              className={`rounded-2xl border p-4 text-left transition-all ${selected ? 'border-accent/55 bg-accent/[0.09] shadow-lg shadow-accent/10' : 'border-line/15 bg-surface/[0.025] hover:border-accent/30'}`}>
              <span className="text-[10px] font-black uppercase tracking-[0.18em] text-accent">Strategy {item.number}</span>
              <span className="mt-2 block text-base font-black text-ink">{item.name}</span>
              <span className="mt-2 block text-xs leading-relaxed text-ink-3">{item.subtitle}</span>
              <span className="mt-3 flex items-center justify-between text-[11px] font-semibold text-ink-2"><span>{done}/{item.checklist.length} reviewed</span><ChevronRight className="h-4 w-4" /></span>
            </button>
          );
        })}
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(280px,0.8fr)]">
        <section className="rounded-3xl border border-line/15 bg-surface/[0.035] p-4 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-accent">Strategy {strategy.number}</p>
              <h2 className="mt-1 text-2xl font-black text-ink">{strategy.name}</h2>
              <p className="mt-1 text-sm text-ink-2">{strategy.direction}</p>
              <p className="mt-1 text-xs text-ink-3">{strategy.timeframe}</p>
            </div>
            <div className="rounded-2xl border border-accent/20 bg-accent/[0.06] px-3 py-2 text-right">
              <p className="text-[10px] font-bold uppercase tracking-wider text-ink-3">Your review</p>
              <p className="text-2xl font-black tabular-nums text-accent">{completed}/{strategy.checklist.length}</p>
            </div>
          </div>
          <div className="mt-5 flex flex-wrap gap-2" role="tablist" aria-label="Strategy lesson sections">
            {TABS.map((item) => {
              const Icon = item.icon;
              return <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} onClick={() => setTab(item.id)}
                className={`inline-flex min-h-10 items-center gap-2 rounded-xl border px-3 text-xs font-bold transition-colors ${tab === item.id ? 'border-accent/40 bg-accent/10 text-accent' : 'border-line/15 text-ink-2 hover:border-accent/25'}`}>
                <Icon className="h-4 w-4" />{item.label}
              </button>;
            })}
          </div>
          <div className="mt-4 space-y-3" role="tabpanel">
            {sections.map((line, index) => <div key={line} className="flex gap-3 rounded-2xl border border-line/10 bg-canvas/25 p-4">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-accent/20 bg-accent/[0.07] text-xs font-black text-accent">{index + 1}</span>
              <p className="text-sm leading-relaxed text-ink-2">{line}</p>
            </div>)}
          </div>
        </section>

        <aside className="space-y-5">
          <section className="rounded-3xl border border-line/15 bg-surface/[0.035] p-4 sm:p-5">
            <div className="flex items-center gap-2"><ClipboardCheck className="h-5 w-5 text-accent" /><h3 className="font-black text-ink">Practice checklist</h3></div>
            <p className="mt-1 text-xs leading-relaxed text-ink-3">Check each rule after you can explain it in your own words.</p>
            <div className="mt-4 space-y-2">
              {strategy.checklist.map((item) => {
                const checked = progress.checked.includes(item);
                return <label key={item} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-xs leading-relaxed transition-colors ${checked ? 'border-up/35 bg-up/[0.06] text-ink' : 'border-line/10 bg-canvas/20 text-ink-2'}`}>
                  <input type="checkbox" checked={checked} onChange={() => toggleCheck(item)} className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-400" />
                  <span>{item}</span>
                </label>;
              })}
            </div>
            {completed === strategy.checklist.length && <p className="mt-3 flex items-center gap-2 text-xs font-bold text-up"><CheckCircle2 className="h-4 w-4" /> Review checklist completed</p>}
          </section>

          <section className="rounded-3xl border border-accent/20 bg-accent/[0.045] p-4 sm:p-5">
            <div className="flex items-center gap-2"><TrendingUp className="h-5 w-5 text-accent" /><h3 className="font-black text-ink">Risk budget planner</h3></div>
            <p className="mt-1 text-xs leading-relaxed text-ink-3">Calculate a cash-risk allowance only. This does not calculate lot size or account for contract specifications.</p>
            <label className="mt-4 block text-xs font-semibold text-ink-2">Account capital
              <input value={capital} onChange={(event) => setCapital(event.target.value)} inputMode="decimal" type="number" min="0" className="mt-1 min-h-11 w-full rounded-xl border border-line/15 bg-canvas px-3 text-sm text-ink" />
            </label>
            <label className="mt-3 block text-xs font-semibold text-ink-2">Risk allowance (%)
              <input value={riskPercent} onChange={(event) => setRiskPercent(event.target.value)} inputMode="decimal" type="number" min="0" max="100" step="0.1" className="mt-1 min-h-11 w-full rounded-xl border border-line/15 bg-canvas px-3 text-sm text-ink" />
            </label>
            <div className="mt-4 rounded-2xl border border-accent/20 bg-canvas/35 p-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-ink-3">Maximum planned cash risk</p>
              <p className="mt-1 text-2xl font-black tabular-nums text-accent">{riskBudget === null ? 'Check inputs' : riskBudget.toLocaleString(undefined, { maximumFractionDigits: 2 })}</p>
              <p className="mt-1 text-[10px] text-ink-3">In the same currency as the capital amount you entered.</p>
            </div>
          </section>

          <section className="rounded-3xl border border-line/15 bg-surface/[0.035] p-4 sm:p-5">
            <h3 className="font-black text-ink">My practice notes</h3>
            <textarea value={progress.note} onChange={(event) => updateNote(event.target.value)} rows={4} placeholder="What evidence would make you accept or reject this setup?" className="mt-3 w-full resize-y rounded-xl border border-line/15 bg-canvas px-3 py-3 text-sm text-ink placeholder:text-ink-3" />
            <p className="mt-2 text-[10px] text-ink-3">Saved on this device automatically. Account sync is not enabled for these notes yet.</p>
          </section>
        </aside>
      </div>
      <p className="rounded-2xl border border-warn/25 bg-warn/[0.06] p-4 text-xs leading-relaxed text-ink-2">Educational tool only. A completed checklist is your own record of study, not proof of trading competence or a signal to place a trade. Strategy references can still lose money; verify current rules and instrument specifications before any live use.</p>
    </section>
  );
}

export default StrategyDissectionStudio;
