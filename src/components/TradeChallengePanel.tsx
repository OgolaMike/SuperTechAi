import { useEffect, useRef, useState } from 'react';
import { appwriteAccount } from '@/lib/appwrite';
import {
  Activity, Award, BookOpen, Brain, Check, CircleDollarSign,
  Compass, Crosshair, FlaskConical, LineChart, LockKeyhole,
  RotateCcw, ShieldCheck, Sparkles, Target, Trophy, Waves,
} from 'lucide-react';
type ChallengeTask = { id: string; label: string; detail: string };
type Challenge = {
  id: string;
  number: string;
  title: string;
  subtitle: string;
  category: string;
  level: string;
  icon: typeof Target;
  mission: string;
  learn: string[];
  tasks: ChallengeTask[];
  mastery: string;
};
type CompoundingStep = { trade: number; lotSize: number };
const COMPOUNDING_STEPS: CompoundingStep[] = [
  { trade: 1, lotSize: 0.5 },
  { trade: 2, lotSize: 1 },
  { trade: 3, lotSize: 2 },
  { trade: 4, lotSize: 4 },
  { trade: 5, lotSize: 8 },
  { trade: 6, lotSize: 16 },
  { trade: 7, lotSize: 32 },
  { trade: 8, lotSize: 64 },
  { trade: 9, lotSize: 128 },
  { trade: 10, lotSize: 256 },
  { trade: 11, lotSize: 400 },
];
const CHALLENGES: Challenge[] = [
  {
    id: 'market-structure', number: '02', title: 'Market Structure Detective',
    subtitle: 'Read the story behind price.',
    category: 'Price action', level: 'Foundation → Intermediate', icon: Compass,
    mission: 'Study one instrument and correctly classify its environment before looking for an entry. Your job is to describe what price is doing, not predict what it must do.',
    learn: ['Identify confirmed swing highs and swing lows.', 'Distinguish higher highs / higher lows from lower highs / lower lows.', 'Recognise a range, a transition and a possible structure break.', 'Separate a candle wick from a confirmed close beyond a swing.'],
    tasks: [
      { id: 'ms-1', label: 'Mark 20 meaningful swing highs and lows', detail: 'Use completed candles. Label each point and explain why it qualifies as a swing.' },
      { id: 'ms-2', label: 'Classify 10 chart examples', detail: 'Record trend up, trend down, range or transition. Include the evidence for each label.' },
      { id: 'ms-3', label: 'Find 5 structure breaks and 5 false breaks', detail: 'Compare wick-only breaches with closes and follow-through. Do not assume every break reverses the market.' },
      { id: 'ms-4', label: 'Write a pre-trade market narrative', detail: 'State current structure, key swing, invalidation level and what would change your view.' },
      { id: 'ms-5', label: 'Pass a 10-chart blind review', detail: 'Hide future candles, classify the chart, then reveal them and score your reasoning.' },
    ],
    mastery: 'At least 8/10 blind chart classifications correct, with evidence and invalidation recorded.',
  },
  {
    id: 'trend-range', number: '03', title: 'Trend or Range? Regime Mastery',
    subtitle: 'Stop forcing one strategy into every market.',
    category: 'Market context', level: 'Intermediate', icon: Waves,
    mission: 'Build the habit of identifying market conditions first. Test how your chosen setup behaves in trends, ranges and unstable transitions.',
    learn: ['Recognise directional movement versus rotational movement.', 'Use swing progression and volatility behaviour as context.', 'Understand why trend-following entries can fail in ranges.', 'Create explicit no-trade conditions for unclear regimes.'],
    tasks: [
      { id: 'tr-1', label: 'Collect 15 trend examples and 15 range examples', detail: 'Annotate the boundaries, swing sequence and evidence used to classify each regime.' },
      { id: 'tr-2', label: 'Define your regime filter', detail: 'Write objective conditions that must be present before your setup is allowed.' },
      { id: 'tr-3', label: 'Replay 20 setups across both regimes', detail: 'Record outcomes separately; include costs and missed opportunities.' },
      { id: 'tr-4', label: 'Create a transition / uncertainty rule', detail: 'Specify when conflicting evidence means stand aside rather than guess.' },
      { id: 'tr-5', label: 'Complete a regime review', detail: 'Compare performance by regime and identify where your strategy should not be used.' },
    ],
    mastery: 'A written regime playbook and a sample showing that you can correctly stand aside when conditions do not fit.',
  },
  {
    id: 'levels-liquidity', number: '04', title: 'Precision Levels & Liquidity Map',
    subtitle: 'Know where decisions matter.',
    category: 'Price action', level: 'Intermediate', icon: Crosshair,
    mission: 'Map meaningful areas before price reaches them. Learn to treat support, resistance and liquidity as zones and hypotheses—not magical lines.',
    learn: ['Distinguish major and minor support/resistance.', 'Map prior highs/lows and obvious stop clusters as potential liquidity areas.', 'Understand sweep, rejection, acceptance and breakout retest.', 'Plan invalidation before an entry.'],
    tasks: [
      { id: 'll-1', label: 'Map 3 higher-timeframe zones on 10 instruments', detail: 'Keep zones limited to areas with clear historical reactions or structural relevance.' },
      { id: 'll-2', label: 'Study 10 liquidity sweeps', detail: 'Record what happened after the sweep; include examples that continued through the level.' },
      { id: 'll-3', label: 'Document 10 breakout-and-retest examples', detail: 'Separate a clean retest from a failed breakout and explain the confirmation used.' },
      { id: 'll-4', label: 'Set entry, stop and invalidation before replay', detail: 'Write the plan before revealing subsequent candles to avoid hindsight bias.' },
      { id: 'll-5', label: 'Complete a level-quality scorecard', detail: 'Score clarity, timeframe relevance, reaction history and available room to target.' },
    ],
    mastery: 'Ten complete level plans with a defined invalidation point and no hindsight edits.',
  },
  {
    id: 'multi-timeframe', number: '05', title: 'Multi-Timeframe Confluence Architect',
    subtitle: 'Connect the big picture to the entry.',
    category: 'Analysis', level: 'Intermediate → Advanced', icon: LineChart,
    mission: 'Build a repeatable top-down process. Higher timeframes provide context; lower timeframes refine execution without overriding the original risk plan.',
    learn: ['Assign a clear job to each timeframe.', 'Avoid treating every timeframe as an independent vote.', 'Recognise conflict and define when it cancels a setup.', 'Keep the entry timeframe consistent with the tested plan.'],
    tasks: [
      { id: 'mt-1', label: 'Choose a fixed three-timeframe workflow', detail: 'Define context, setup and execution timeframes for one trading style.' },
      { id: 'mt-2', label: 'Analyse 15 charts from high to low timeframe', detail: 'Write the higher-timeframe bias before opening the execution chart.' },
      { id: 'mt-3', label: 'Record 10 aligned and 10 conflicting examples', detail: 'Track what your rules say to do in each case; do not cherry-pick outcomes.' },
      { id: 'mt-4', label: 'Create a confluence checklist', detail: 'Use only factors that are independently meaningful and included in your test.' },
      { id: 'mt-5', label: 'Complete 10 top-down trade plans', detail: 'Each plan must include context, trigger, invalidation, target logic and risk.' },
    ],
    mastery: 'Ten complete top-down plans, with conflicts handled by a written rule rather than impulse.',
  },
  {
    id: 'risk-first', number: '06', title: 'Risk-First Capital Guardian',
    subtitle: 'Protect the account before pursuing a return.',
    category: 'Risk management', level: 'Essential', icon: ShieldCheck,
    mission: 'Make risk calculation a prerequisite to every trade. The challenge is complete only when you can explain the maximum loss before considering the possible reward.',
    learn: ['Understand account risk, stop distance and position size.', 'Calculate risk in money and R multiples.', 'Account for spread, commission, slippage and contract specifications.', 'Set daily and weekly loss limits and respect them.'],
    tasks: [
      { id: 'rf-1', label: 'Write a personal risk policy', detail: 'Define risk per idea, maximum simultaneous exposure, daily stop and weekly review trigger.' },
      { id: 'rf-2', label: 'Calculate position size for 20 scenarios', detail: 'Use: risk budget ÷ monetary loss per unit at the stop. Verify pip/point value and contract size with your broker.' },
      { id: 'rf-3', label: 'Model 5 consecutive losses', detail: 'Calculate the effect of fixed-fractional risk and explain why recovery is not symmetrical.' },
      { id: 'rf-4', label: 'Include trading costs in 10 plans', detail: 'Estimate spread, commission and plausible slippage; reject plans where costs undermine the tested edge.' },
      { id: 'rf-5', label: 'Complete 10 risk-approved paper plans', detail: 'No plan counts unless stop, size, maximum loss and invalidation are written first.' },
    ],
    mastery: 'All 10 plans have a correctly calculated maximum loss and comply with your written limits.',
  },
  {
    id: 'execution', number: '07', title: 'Execution Sniper & Patience Lab',
    subtitle: 'Wait for your setup. Execute your rules.',
    category: 'Execution', level: 'Intermediate', icon: Target,
    mission: 'Improve the quality of decisions at the moment of execution. A missed trade is acceptable; an impulsive trade outside the plan is a process failure.',
    learn: ['Define a valid trigger and confirmation.', 'Differentiate market, limit and stop orders conceptually.', 'Plan stop placement and order cancellation conditions.', 'Measure slippage, missed entries and rule violations.'],
    tasks: [
      { id: 'ex-1', label: 'Write one exact entry trigger', detail: 'Specify the market condition, trigger candle or event, and what invalidates the setup.' },
      { id: 'ex-2', label: 'Replay 20 opportunities without jumping early', detail: 'Mark valid, invalid and missed setups. Do not move the trigger to fit the chart.' },
      { id: 'ex-3', label: 'Practise order placement in demo', detail: 'Use the broker demo environment to understand order type, stop, target and cancellation.' },
      { id: 'ex-4', label: 'Record 10 execution-quality scores', detail: 'Score plan adherence, entry deviation, slippage and whether the stop remained unchanged.' },
      { id: 'ex-5', label: 'Complete a no-chase week', detail: 'For five sessions, do not enter after your predefined trigger has passed.' },
    ],
    mastery: 'At least 90% rule adherence across the recorded practice opportunities; no chasing in the five-session exercise.',
  },
  {
    id: 'backtest', number: '08', title: 'Strategy Scientist: Backtest to Forward Test',
    subtitle: 'Replace assumptions with evidence.',
    category: 'Research', level: 'Advanced', icon: FlaskConical,
    mission: 'Turn a trading idea into a testable hypothesis. Use a fixed rule set, a meaningful sample and honest records—including losing periods.',
    learn: ['Define objective entry, exit and filter rules.', 'Avoid look-ahead and survivorship bias.', 'Separate development data from out-of-sample data.', 'Understand win rate, average win/loss, expectancy and drawdown.'],
    tasks: [
      { id: 'bt-1', label: 'Write a one-page strategy specification', detail: 'Define instrument, session, timeframe, setup, trigger, stop, exit and exclusions.' },
      { id: 'bt-2', label: 'Backtest at least 100 historical examples', detail: 'Log every qualifying setup in sequence, not only attractive winners. Include costs.' },
      { id: 'bt-3', label: 'Calculate expectancy and drawdown', detail: 'Expectancy in R = (win rate × average win in R) − (loss rate × average loss in R).' },
      { id: 'bt-4', label: 'Test on unseen data', detail: 'Freeze the rules, then evaluate a separate period or sample without tuning to its results.' },
      { id: 'bt-5', label: 'Forward-test in demo for 20 sessions', detail: 'Track live decision conditions and execution differences before considering any real capital.' },
    ],
    mastery: 'A reproducible 100-trade backtest, out-of-sample review and 20-session demo log. A positive result is not guaranteed.',
  },
  {
    id: 'journal-edge', number: '09', title: 'Trading Journal & Edge Investigator',
    subtitle: 'Find out what actually works for you.',
    category: 'Performance analytics', level: 'Advanced', icon: BookOpen,
    mission: 'Build a truthful dataset of your decisions. Learn to distinguish a repeatable edge from a lucky streak or a small sample.',
    learn: ['Record planned and actual execution separately.', 'Measure outcomes in R, not only money.', 'Segment results by setup, regime, session and mistake type.', 'Use sample size and uncertainty when interpreting results.'],
    tasks: [
      { id: 'je-1', label: 'Create a standard trade journal template', detail: 'Include screenshot before/after, thesis, setup, risk, entry, exit, costs, R result and emotions.' },
      { id: 'je-2', label: 'Log 30 consecutive demo trades', detail: 'Record every trade taken under the same rules, including losses and rule breaks.' },
      { id: 'je-3', label: 'Calculate core performance statistics', detail: 'Calculate win rate, average win/loss, expectancy, profit factor and maximum drawdown.' },
      { id: 'je-4', label: 'Find your three biggest leak patterns', detail: 'Segment results and identify recurring errors; avoid drawing strong conclusions from tiny groups.' },
      { id: 'je-5', label: 'Write one evidence-based improvement', detail: 'Change one variable at a time and define how you will test whether it helps.' },
    ],
    mastery: 'Thirty consecutive logged trades and a written review that separates evidence from assumptions.',
  },
  {
    id: 'psychology', number: '10', title: 'Psychology & Emotional Discipline',
    subtitle: 'Train the operator, not just the strategy.',
    category: 'Psychology', level: 'Essential', icon: Brain,
    mission: 'Learn to recognise emotional triggers and build practical safeguards. Your goal is not to eliminate emotion; it is to stop emotion from rewriting your rules.',
    learn: ['Recognise FOMO, revenge trading, overconfidence and loss aversion.', 'Use pre-trade and post-trade routines.', 'Separate a good decision from a profitable outcome.', 'Use pauses and hard limits after emotional triggers.'],
    tasks: [
      { id: 'ps-1', label: 'Identify your five most common triggers', detail: 'Write the situation, thought, emotion, urge and usual behaviour for each trigger.' },
      { id: 'ps-2', label: 'Build a pre-trade state check', detail: 'Rate focus, stress and urgency. Define conditions that mean no trading today.' },
      { id: 'ps-3', label: 'Practise a mandatory pause after a loss', detail: 'Use a written cooldown rule; do not immediately increase size or seek a make-back trade.' },
      { id: 'ps-4', label: 'Complete 10 process-first reviews', detail: 'Grade rule adherence before looking at profit or loss. A disciplined loss can be a good trade.' },
      { id: 'ps-5', label: 'Complete a five-session no-revenge streak', detail: 'Stop when your rule says stop. Record every urge to break the rule and how you responded.' },
    ],
    mastery: 'Five sessions with no revenge trades and ten reviews graded on process, not outcome.',
  },
  {
    id: 'news-session', number: '11', title: 'News, Sessions & Volatility Navigator',
    subtitle: 'Understand when the environment changes.',
    category: 'Market conditions', level: 'Intermediate → Advanced', icon: Activity,
    mission: 'Learn how scheduled events, session transitions, liquidity and changing volatility can affect execution. This is a context challenge, not a signal to trade every announcement.',
    learn: ['Read an economic calendar and identify high-impact events.', 'Understand spread widening, slippage and fast price movement.', 'Compare session behaviour using your own instrument data.', 'Define when to reduce activity or stand aside.'],
    tasks: [
      { id: 'ns-1', label: 'Build a weekly event watchlist', detail: 'Record event, currency/market affected, expected time in your local timezone and your no-trade window.' },
      { id: 'ns-2', label: 'Observe 10 event windows without trading', detail: 'Compare spread, range and price behaviour before, during and after the event.' },
      { id: 'ns-3', label: 'Study 10 session transitions', detail: 'Record volatility and liquidity observations for the instrument you trade.' },
      { id: 'ns-4', label: 'Write a volatility safety protocol', detail: 'Define maximum acceptable spread, slippage tolerance and conditions that cancel an entry.' },
      { id: 'ns-5', label: 'Review event-filter impact on your setup', detail: 'Compare tested samples with and without the filter; keep it only if evidence supports it.' },
    ],
    mastery: 'A documented event protocol and 20 observations, including a clear decision to stand aside when conditions are unsuitable.',
  },

];
const TOTAL_TASKS = COMPOUNDING_STEPS.length + CHALLENGES.reduce((sum, challenge) => sum + challenge.tasks.length, 0);
function storageKey(memberId: string) {
  return 'supertech-challenge-centre-v1:' + memberId;
}
function isProgressRecord(value: unknown): value is Record<string, string[]> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value)
    && Object.values(value).every((items) => Array.isArray(items) && items.every((item) => typeof item === 'string')));
}
function loadProgress(key: string): Record<string, string[]> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? '{}');
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, string[]] =>
        Array.isArray(entry[1]) && entry[1].every((item) => typeof item === 'string'),
      ));
    }
  } catch {
    // Keep the challenge centre usable if local storage is unavailable.
  }
  return {};
}
function money(value: number) {
  return value.toLocaleString('en-US', {
    minimumFractionDigits: value % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
}
export function TradeChallengePanel({ memberId }: { memberId: string }) {
  const key = storageKey(memberId);
  const cloudPrefsKey = 'supertechChallengeProgressV1';
  const [progressByChallenge, setProgressByChallenge] = useState<Record<string, string[]>>(() => loadProgress(key));
  const [activeId, setActiveId] = useState('compounding');
  const [cloudReady, setCloudReady] = useState(false);
  const [syncStatus, setSyncStatus] = useState<'loading' | 'saving' | 'synced' | 'local'>('loading');
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => {
    let cancelled = false;
    setCloudReady(false);
    setSyncStatus('loading');
    const localProgress = loadProgress(key);
    setProgressByChallenge(localProgress);
    appwriteAccount.getPrefs().then(async (prefs) => {
      if (cancelled) return;
      const cloudProgress = prefs[cloudPrefsKey];
      const restored = isProgressRecord(cloudProgress) ? cloudProgress : localProgress;
      setProgressByChallenge(restored);
      setCloudReady(true);
      setSyncStatus('synced');
      if (!isProgressRecord(cloudProgress) && Object.keys(localProgress).length) {
        await appwriteAccount.updatePrefs({ ...prefs, [cloudPrefsKey]: localProgress });
      }
    }).catch(() => {
      if (cancelled) return;
      setCloudReady(true);
      setSyncStatus('local');
    });
    return () => { cancelled = true; };
  }, [key]);
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(progressByChallenge));
    } catch {
      // Local fallback is best-effort when browser storage is unavailable.
    }
    if (!cloudReady) return;
    setSyncStatus('saving');
    const snapshot = progressByChallenge;
    const timer = window.setTimeout(() => {
      saveQueue.current = saveQueue.current.then(async () => {
        const prefs = await appwriteAccount.getPrefs();
        await appwriteAccount.updatePrefs({ ...prefs, [cloudPrefsKey]: snapshot });
      }).then(() => setSyncStatus('synced')).catch(() => setSyncStatus('local'));
    }, 500);
    return () => window.clearTimeout(timer);
  }, [key, cloudReady, progressByChallenge]);
  const challengeTasks = (id: string) => id === 'compounding'
    ? COMPOUNDING_STEPS.map((step) => ({ id: 'trade-' + step.trade, label: 'Trade ' + String(step.trade).padStart(2, '0'), detail: 'Volatility 25 Index · lot size ' + money(step.lotSize) + ' · profit target: 5.00 price points' }))
    : CHALLENGES.find((challenge) => challenge.id === id)?.tasks ?? [];
  const allIds = ['compounding', ...CHALLENGES.map((challenge) => challenge.id)];
  const totalCompleted = allIds.reduce((sum, id) => sum + (progressByChallenge[id]?.length ?? 0), 0);
  const overallPercent = Math.round((totalCompleted / TOTAL_TASKS) * 100);
  const activeTasks = challengeTasks(activeId);
  const activeCompleted = progressByChallenge[activeId] ?? [];
  const activePercent = Math.round((activeCompleted.length / activeTasks.length) * 100);
    const toggleTask = (challengeId: string, taskId: string) => {
    setProgressByChallenge((current) => {
      const existing = current[challengeId] ?? [];
      const next = existing.includes(taskId)
        ? existing.filter((id) => id !== taskId)
        : [...existing, taskId];
      return { ...current, [challengeId]: next };
    });
  };
  const resetCurrent = () => {
    if (activeCompleted.length === 0) return;
    if (window.confirm('Reset progress for this challenge?')) {
      setProgressByChallenge((current) => ({ ...current, [activeId]: [] }));
    }
  };
  const resetAll = () => {
    if (totalCompleted === 0) return;
    if (window.confirm('Reset all Challenge Centre progress? This cannot be undone.')) {
      setProgressByChallenge({});
    }
  };
  const challengeMeta = activeId === 'compounding' ? {
    number: '01', title: 'Compounding Challenge', subtitle: 'Volatility 25 · 11-step lot-size challenge',
    category: 'Personal challenge', level: 'Discipline first', mission: 'Complete the 11-step practice sequence on Volatility 25 Index. The lot size progresses from 0.5 to 400; the profit target is a fixed 5.00-point price change on each step. These are challenge parameters, not a promise of profit.',
    learn: ['Asset: Volatility 25 Index.', 'Lot size progresses from 0.5 to 400 across the 11 steps.', 'Profit target: 5.00 price points per trade; this is a price movement, not a cash amount.', 'Check margin, stop-loss and maximum loss before any live execution.'],
    mastery: 'All 11 steps reviewed and checked off. Completion does not mean the account achieved the listed targets.',
  } : CHALLENGES.find((challenge) => challenge.id === activeId);
  const ActiveIcon = activeId === 'compounding' ? CircleDollarSign : CHALLENGES.find((challenge) => challenge.id === activeId)?.icon ?? Target;
  return (
    <section className="mt-8 space-y-6" data-testid="challenge-centre-panel">
      <header className="relative overflow-hidden rounded-3xl border border-accent/25 bg-gradient-to-br from-accent/[0.13] via-surface/[0.04] to-up/[0.07] p-5 sm:p-7">
        <div className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full bg-accent/10 blur-3xl" />
        <div className="relative">
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-accent">
            <Sparkles className="h-4 w-4" /> SuperTech AI · Learn by doing
          </p>
          <h1 className="mt-2 text-3xl font-black tracking-tight text-ink sm:text-4xl">Challenge Centre</h1>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-2">
            Eleven practical challenges designed to build market understanding, risk discipline, execution skill and evidence-based decision-making. Progress is earned through practice—not promises of profit.
          </p>
          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-line/15 bg-canvas/35 p-3">
              <p className="text-xs text-ink-3">Challenges</p>
              <p className="mt-1 text-2xl font-black text-ink">11</p>
              <p className="text-[11px] text-ink-3">1 compounding + 10 mastery</p>
            </div>
            <div className="rounded-2xl border border-line/15 bg-canvas/35 p-3">
              <p className="text-xs text-ink-3">Your completed tasks</p>
              <p className="mt-1 text-2xl font-black tabular-nums text-ink">{totalCompleted}<span className="text-base text-ink-3"> / {TOTAL_TASKS}</span></p>
              <p className="text-[11px] text-ink-3">Across all challenges</p>
            </div>
            <div className="rounded-2xl border border-line/15 bg-canvas/35 p-3">
              <p className="text-xs text-ink-3">Overall progress</p>
              <p className="mt-1 text-2xl font-black tabular-nums text-up">{overallPercent}%</p>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface/10">
                <div className="h-full rounded-full bg-gradient-to-r from-accent to-up transition-all" style={{ width: String(overallPercent) + '%' }} />
              </div>
            </div>
          </div>
        </div>
      </header>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-ink">Your challenge pathway</h2>
          <p className="text-xs text-ink-3">Choose a challenge to open its lessons and interactive checklist.</p>
        </div>
        <button type="button" onClick={resetAll} disabled={totalCompleted === 0}
          className="inline-flex items-center gap-2 rounded-xl border border-line/20 px-3 py-2 text-xs font-semibold text-ink-2 transition-colors hover:border-down/40 hover:text-down disabled:cursor-not-allowed disabled:opacity-40">
          <RotateCcw className="h-3.5 w-3.5" /> Reset all progress
        </button>
      </div>
      <section className="hud-panel rounded-3xl border border-accent/25 bg-surface/[0.035] p-5 sm:p-7">
        {challengeMeta && (
          <>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="rounded-2xl border border-accent/25 bg-accent/10 p-3 text-accent"><ActiveIcon className="h-6 w-6" /></div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-accent">{challengeMeta.number} · {challengeMeta.category} · {challengeMeta.level}</p>
                  <h2 className="mt-1 text-2xl font-black tracking-tight text-ink">{challengeMeta.title}</h2>
                  <p className="mt-1 text-sm text-ink-2">{challengeMeta.subtitle}</p>
                </div>
              </div>
              <button type="button" onClick={resetCurrent} disabled={activeCompleted.length === 0}
                className="inline-flex items-center gap-2 rounded-xl border border-line/20 px-3 py-2 text-xs font-semibold text-ink-2 hover:border-down/40 hover:text-down disabled:opacity-40">
                <RotateCcw className="h-3.5 w-3.5" /> Reset this challenge
              </button>
            </div>
            <div className="mt-5 rounded-2xl border border-line/15 bg-canvas/30 p-4">
              <p className="text-xs font-bold uppercase tracking-wider text-accent">Your mission</p>
              <p className="mt-2 text-sm leading-relaxed text-ink-2">{challengeMeta.mission}</p>
              <p className="mt-4 text-xs font-bold uppercase tracking-wider text-ink">Skills you will build</p>
              <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                {challengeMeta.learn.map((item) => <li key={item} className="flex gap-2 text-xs leading-relaxed text-ink-2"><Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-up" />{item}</li>)}
              </ul>
              {activeId === 'compounding' && (
                <div className="mt-4 rounded-xl border border-up/25 bg-up/[0.06] p-4" data-testid="challenge-profit-explanation">
                  <p className="text-xs font-bold uppercase tracking-wider text-up">How the target calculation works</p>
                  <p className="mt-2 text-xs leading-relaxed text-ink-2">Asset: Volatility 25 Index. The lot-size range is 0.5–400 and the target is a 5.00-point price change.</p>
                  <p className="mt-3 text-center text-base font-black tabular-nums text-ink">0.5 lot × 5.00-point move = $2.50 illustrative amount</p>
                  <p className="mt-2 text-[11px] leading-relaxed text-ink-3">The amounts shown for each step are simplified illustrations, not broker-verified profit. Actual account P/L depends on Deriv’s contract specification, tick value, account currency and execution costs.</p>
                </div>
              )}
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-ink">Action checklist</h3>
                <p className="text-xs text-ink-3">Tick each item only after completing the exercise and recording your evidence.</p>
              </div>
              <div className="text-right">
                <p className="text-xl font-black tabular-nums text-ink">{activeCompleted.length}/{activeTasks.length}</p>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-ink-3">{activePercent}% complete</p>
              </div>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface/10"><div className="h-full rounded-full bg-gradient-to-r from-accent to-up transition-all" style={{ width: String(activePercent) + '%' }} /></div>
            {activeId === 'compounding' && (
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-line/15 bg-canvas/30 p-3"><p className="text-xs text-ink-3">Completed steps</p><p className="mt-1 text-lg font-bold text-up tabular-nums">{activeCompleted.length + ' / 11'}</p></div>
                <div className="rounded-xl border border-line/15 bg-canvas/30 p-3"><p className="text-xs text-ink-3">Asset</p><p className="mt-1 text-lg font-bold text-ink tabular-nums">{'Volatility 25 Index'}</p></div>
                <div className="rounded-xl border border-line/15 bg-canvas/30 p-3"><p className="text-xs text-ink-3">Profit target (price change)</p><p className="mt-1 text-lg font-bold text-ink tabular-nums">{'5 points'}</p></div>
              </div>
            )}
            <div className="mt-4 space-y-2">
              {activeTasks.map((task, index) => {
                const checked = activeCompleted.includes(task.id);
                const step = activeId === 'compounding' ? COMPOUNDING_STEPS[index] : undefined;
                return (
                  <label key={task.id} className={'flex cursor-pointer items-start gap-3 rounded-2xl border p-3.5 transition-colors ' + (checked ? 'border-up/40 bg-up/[0.06]' : 'border-line/15 bg-canvas/20 hover:border-accent/35')}>
                    <input type="checkbox" checked={checked} onChange={() => toggleTask(activeId, task.id)}
                      aria-label={'Mark ' + task.label + ' as completed'} className="mt-1 h-5 w-5 shrink-0 cursor-pointer accent-emerald-400" />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-ink">{task.label}</span>
                        {checked && <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-up"><Check className="h-3.5 w-3.5" /> Done</span>}
                      </span>
                      <span className="mt-1 block text-xs leading-relaxed text-ink-3">{task.detail}</span>
                      {step && (
                        <span className="mt-2 block rounded-lg border border-up/20 bg-up/[0.06] px-3 py-2 text-xs">
                          <span className="block font-semibold text-ink-2">{'Lot size: ' + money(step.lotSize) + ' · Target price change: 5.00 points'}</span>
                          <span className="mt-1 block font-bold tabular-nums text-up">{money(step.lotSize) + ' lot × 5.00-point move = 
                    </span>
                  </label>
                );
              })}
            </div>
            <div className="mt-5 rounded-2xl border border-accent/20 bg-accent/[0.055] p-4">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-accent"><Award className="h-4 w-4" /> Mastery standard</div>
              <p className="mt-2 text-sm leading-relaxed text-ink-2">{challengeMeta.mastery}</p>
              {activePercent === 100 && <p className="mt-3 inline-flex items-center gap-2 rounded-full border border-up/30 bg-up/10 px-3 py-1.5 text-xs font-bold text-up"><Trophy className="h-4 w-4" /> Challenge checklist completed</p>}
            </div>
          </>
        )}
      </section>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <button type="button" data-testid="challenge-card" onClick={() => setActiveId('compounding')}
          className={'rounded-2xl border p-4 text-left transition-all ' + (activeId === 'compounding' ? 'border-accent/50 bg-accent/[0.09] shadow-lg shadow-accent/5' : 'border-line/15 bg-surface/[0.025] hover:border-accent/35')}>
          <div className="flex items-start justify-between gap-3">
            <div className="rounded-xl border border-accent/25 bg-accent/10 p-2.5 text-accent"><CircleDollarSign className="h-5 w-5" /></div>
            <span className="flex min-w-14 flex-col items-center rounded-xl border border-accent/30 bg-accent/10 px-3 py-2 text-accent"><span className="text-[10px] font-bold uppercase tracking-wider">Challenge</span><span className="text-2xl font-black leading-none tabular-nums">01</span></span>
          </div>
          <h3 className="mt-3 text-lg font-black leading-snug tracking-tight text-ink sm:text-xl">Compounding Challenge</h3>
          <p className="mt-1 text-xs leading-relaxed text-ink-2">A step-by-step tracking exercise for reviewing each planned trade and recording what actually happened. Volatility 25 Index · lot size 0.5–400 · fixed 5.00-point profit target. This is a practice specification, not a return guarantee.</p>
          <div className="mt-3 flex items-center justify-between text-xs text-ink-2">
            <span>{(progressByChallenge.compounding ?? []).length}/11 completed</span><span>{Math.round(((progressByChallenge.compounding ?? []).length / 11) * 100)}%</span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface/10"><div className="h-full rounded-full bg-accent" style={{ width: String(((progressByChallenge.compounding ?? []).length / 11) * 100) + '%' }} /></div>
        </button>
        {CHALLENGES.map((challenge) => {
          const Icon = challenge.icon;
          const done = (progressByChallenge[challenge.id] ?? []).length;
          const percent = Math.round((done / challenge.tasks.length) * 100);
          return (
            <button key={challenge.id} type="button" data-testid="challenge-card" onClick={() => setActiveId(challenge.id)}
              className={'rounded-2xl border p-4 text-left transition-all ' + (activeId === challenge.id ? 'border-accent/50 bg-accent/[0.09] shadow-lg shadow-accent/5' : 'border-line/15 bg-surface/[0.025] hover:border-accent/35')}>
              <div className="flex items-start justify-between gap-3">
                <div className="rounded-xl border border-line/15 bg-surface/[0.07] p-2.5 text-accent"><Icon className="h-5 w-5" /></div>
                <span className="flex min-w-14 flex-col items-center rounded-xl border border-accent/25 bg-accent/10 px-3 py-2 text-accent"><span className="text-[10px] font-bold uppercase tracking-wider">Challenge</span><span className="text-2xl font-black leading-none tabular-nums">{challenge.number}</span></span>
              </div>
              <h3 className="mt-3 text-lg font-black leading-snug tracking-tight text-ink sm:text-xl">{challenge.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-ink-3">{challenge.subtitle}</p>
              <p className="mt-3 text-xs leading-relaxed text-ink-2 line-clamp-3">{challenge.mission}</p>
              <p className="mt-2 text-[11px] leading-relaxed text-ink-3 line-clamp-2"><span className="font-semibold text-accent">Mastery:</span> {challenge.mastery}</p>
              <div className="mt-3 flex items-center justify-between text-xs text-ink-2"><span>{done}/{challenge.tasks.length} tasks</span><span>{percent}%</span></div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface/10"><div className="h-full rounded-full bg-gradient-to-r from-accent to-up" style={{ width: String(percent) + '%' }} /></div>
            </button>
          );
        })}
      </div>
      <div className="rounded-2xl border border-warn/25 bg-warn/[0.06] p-4">
        <div className="flex items-center gap-2 text-sm font-bold text-ink"><LockKeyhole className="h-4 w-4 text-warn" /> The SuperTech trading code</div>
        <p className="mt-2 text-xs leading-relaxed text-ink-2">
          No challenge guarantees consistent profits. Trading involves the risk of losing capital. Complete the research and practice tasks in replay or demo first. Never increase position size to complete a checklist, recover a loss or chase the compounding targets. A completed checkbox records your own progress; it does not verify a broker fill or certify profitability.
        </p>
      </div>
      <p className="text-center text-[11px] text-ink-3" role="status" aria-live="polite">{syncStatus === 'loading' ? 'Loading your saved challenge progress…' : syncStatus === 'saving' ? 'Saving challenge progress to your account…' : syncStatus === 'synced' ? 'Challenge progress is synced to your signed-in account across devices.' : 'Account sync is unavailable. Progress is saved locally on this device until sync returns.'}</p>
    </section>
  );
}
 + money(step.lotSize * 5) + ' illustrative amount'}</span>
                        </span>
                      )}
                    </span>
                  </label>
                );
              })}
            </div>
            <div className="mt-5 rounded-2xl border border-accent/20 bg-accent/[0.055] p-4">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-accent"><Award className="h-4 w-4" /> Mastery standard</div>
              <p className="mt-2 text-sm leading-relaxed text-ink-2">{challengeMeta.mastery}</p>
              {activePercent === 100 && <p className="mt-3 inline-flex items-center gap-2 rounded-full border border-up/30 bg-up/10 px-3 py-1.5 text-xs font-bold text-up"><Trophy className="h-4 w-4" /> Challenge checklist completed</p>}
            </div>
          </>
        )}
      </section>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <button type="button" data-testid="challenge-card" onClick={() => setActiveId('compounding')}
          className={'rounded-2xl border p-4 text-left transition-all ' + (activeId === 'compounding' ? 'border-accent/50 bg-accent/[0.09] shadow-lg shadow-accent/5' : 'border-line/15 bg-surface/[0.025] hover:border-accent/35')}>
          <div className="flex items-start justify-between gap-3">
            <div className="rounded-xl border border-accent/25 bg-accent/10 p-2.5 text-accent"><CircleDollarSign className="h-5 w-5" /></div>
            <span className="flex min-w-14 flex-col items-center rounded-xl border border-accent/30 bg-accent/10 px-3 py-2 text-accent"><span className="text-[10px] font-bold uppercase tracking-wider">Challenge</span><span className="text-2xl font-black leading-none tabular-nums">01</span></span>
          </div>
          <h3 className="mt-3 text-lg font-black leading-snug tracking-tight text-ink sm:text-xl">Compounding Challenge</h3>
          <p className="mt-1 text-xs leading-relaxed text-ink-2">A step-by-step tracking exercise for reviewing each planned trade and recording what actually happened. Volatility 25 Index · lot size 0.5–400 · fixed 5.00-point profit target. This is a practice specification, not a return guarantee.</p>
          <div className="mt-3 flex items-center justify-between text-xs text-ink-2">
            <span>{(progressByChallenge.compounding ?? []).length}/11 completed</span><span>{Math.round(((progressByChallenge.compounding ?? []).length / 11) * 100)}%</span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface/10"><div className="h-full rounded-full bg-accent" style={{ width: String(((progressByChallenge.compounding ?? []).length / 11) * 100) + '%' }} /></div>
        </button>
        {CHALLENGES.map((challenge) => {
          const Icon = challenge.icon;
          const done = (progressByChallenge[challenge.id] ?? []).length;
          const percent = Math.round((done / challenge.tasks.length) * 100);
          return (
            <button key={challenge.id} type="button" data-testid="challenge-card" onClick={() => setActiveId(challenge.id)}
              className={'rounded-2xl border p-4 text-left transition-all ' + (activeId === challenge.id ? 'border-accent/50 bg-accent/[0.09] shadow-lg shadow-accent/5' : 'border-line/15 bg-surface/[0.025] hover:border-accent/35')}>
              <div className="flex items-start justify-between gap-3">
                <div className="rounded-xl border border-line/15 bg-surface/[0.07] p-2.5 text-accent"><Icon className="h-5 w-5" /></div>
                <span className="flex min-w-14 flex-col items-center rounded-xl border border-accent/25 bg-accent/10 px-3 py-2 text-accent"><span className="text-[10px] font-bold uppercase tracking-wider">Challenge</span><span className="text-2xl font-black leading-none tabular-nums">{challenge.number}</span></span>
              </div>
              <h3 className="mt-3 text-lg font-black leading-snug tracking-tight text-ink sm:text-xl">{challenge.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-ink-3">{challenge.subtitle}</p>
              <p className="mt-3 text-xs leading-relaxed text-ink-2 line-clamp-3">{challenge.mission}</p>
              <p className="mt-2 text-[11px] leading-relaxed text-ink-3 line-clamp-2"><span className="font-semibold text-accent">Mastery:</span> {challenge.mastery}</p>
              <div className="mt-3 flex items-center justify-between text-xs text-ink-2"><span>{done}/{challenge.tasks.length} tasks</span><span>{percent}%</span></div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface/10"><div className="h-full rounded-full bg-gradient-to-r from-accent to-up" style={{ width: String(percent) + '%' }} /></div>
            </button>
          );
        })}
      </div>
      <div className="rounded-2xl border border-warn/25 bg-warn/[0.06] p-4">
        <div className="flex items-center gap-2 text-sm font-bold text-ink"><LockKeyhole className="h-4 w-4 text-warn" /> The SuperTech trading code</div>
        <p className="mt-2 text-xs leading-relaxed text-ink-2">
          No challenge guarantees consistent profits. Trading involves the risk of losing capital. Complete the research and practice tasks in replay or demo first. Never increase position size to complete a checklist, recover a loss or chase the compounding targets. A completed checkbox records your own progress; it does not verify a broker fill or certify profitability.
        </p>
      </div>
      <p className="text-center text-[11px] text-ink-3" role="status" aria-live="polite">{syncStatus === 'loading' ? 'Loading your saved challenge progress…' : syncStatus === 'saving' ? 'Saving challenge progress to your account…' : syncStatus === 'synced' ? 'Challenge progress is synced to your signed-in account across devices.' : 'Account sync is unavailable. Progress is saved locally on this device until sync returns.'}</p>
    </section>
  );
}
