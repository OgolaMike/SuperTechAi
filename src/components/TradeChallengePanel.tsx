import { useEffect, useMemo, useState } from 'react';
import { Check, RotateCcw, Sparkles, Target, TrendingUp } from 'lucide-react';

type ChallengeStep = {
  trade: number;
  amount: number;
  target: number;
};

const STEPS: ChallengeStep[] = [
  { trade: 1, amount: 0.5, target: 2.5 },
  { trade: 2, amount: 1, target: 5 },
  { trade: 3, amount: 2, target: 10 },
  { trade: 4, amount: 4, target: 20 },
  { trade: 5, amount: 8, target: 40 },
  { trade: 6, amount: 16, target: 80 },
  { trade: 7, amount: 32, target: 160 },
  { trade: 8, amount: 64, target: 320 },
  { trade: 9, amount: 128, target: 640 },
  { trade: 10, amount: 256, target: 1280 },
  { trade: 11, amount: 400, target: 2000 },
];

const TOTAL_TARGET = STEPS.reduce((sum, step) => sum + step.target, 0);

function storageKey(memberId: string) {
  return `supertech-trade-challenge-v1:${memberId}`;
}

function loadCompleted(key: string): number[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    if (Array.isArray(value)) {
      return value.filter((item): item is number =>
        Number.isInteger(item) && item >= 1 && item <= STEPS.length,
      );
    }
  } catch {
    // Start with an empty challenge if saved data is unavailable.
  }
  return [];
}

function money(value: number) {
  return value.toLocaleString('en-US', {
    minimumFractionDigits: value % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

export function TradeChallengePanel({ memberId }: { memberId: string }) {
  const key = storageKey(memberId);
  const [completed, setCompleted] = useState<number[]>(() => loadCompleted(key));
  const completedSet = useMemo(() => new Set(completed), [completed]);
  const completedCount = completed.length;
  const progress = Math.round((completedCount / STEPS.length) * 100);
  const completedTarget = STEPS.filter((step) => completedSet.has(step.trade))
    .reduce((sum, step) => sum + step.target, 0);
  const nextStep = STEPS.find((step) => !completedSet.has(step.trade));

  useEffect(() => {
    setCompleted(loadCompleted(key));
  }, [key]);

  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(completed));
  }, [key, completed]);

  const toggleStep = (trade: number) => {
    setCompleted((current) => current.includes(trade)
      ? current.filter((item) => item !== trade)
      : [...current, trade].sort((a, b) => a - b));
  };

  const resetChallenge = () => {
    if (completed.length === 0) return;
    if (window.confirm('Reset all 11 challenge checkboxes? This cannot be undone.')) {
      setCompleted([]);
    }
  };

  return (
    <section className="mt-8 space-y-6">
      <header className="space-y-2">
        <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-accent">
          <Sparkles className="h-4 w-4" /> Personal discipline challenge
        </p>
        <h2 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">Trade Compounding Challenge</h2>
        <p className="max-w-3xl text-sm leading-relaxed text-ink-2">
          Challenge yourself to complete all 11 steps. Tick a box only after you have completed that trade.
          Your checklist tracks discipline; it does not place trades or verify broker executions.
        </p>
      </header>

      <div className="hud-panel rounded-2xl border border-accent/25 bg-surface/[0.035] p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-3">Challenge progress</p>
            <p className="mt-1 text-3xl font-bold tabular-nums text-ink">{completedCount}<span className="text-lg text-ink-3"> / 11 trades</span></p>
          </div>
          <div className="rounded-xl border border-accent/25 bg-accent/10 p-3 text-accent">
            <Target className="h-6 w-6" />
          </div>
        </div>
        <div className="mt-4 h-3 overflow-hidden rounded-full bg-surface/10" role="progressbar" aria-label="Challenge completion" aria-valuemin={0} aria-valuemax={11} aria-valuenow={completedCount}>
          <div className="h-full rounded-full bg-gradient-to-r from-accent to-up transition-all duration-500" style={{ width: `${progress}%` }} />
        </div>
        <div className="mt-2 flex items-center justify-between text-xs text-ink-3">
          <span>{progress}% completed</span>
          <span>{11 - completedCount} remaining</span>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-line/15 bg-canvas/35 p-3">
            <p className="text-xs text-ink-3">Next step</p>
            <p className="mt-1 text-lg font-bold text-ink">{nextStep ? `Trade ${nextStep.trade}` : 'Challenge complete'}</p>
          </div>
          <div className="rounded-xl border border-line/15 bg-canvas/35 p-3">
            <p className="text-xs text-ink-3">Completed target total</p>
            <p className="mt-1 text-lg font-bold tabular-nums text-up">${money(completedTarget)}</p>
          </div>
          <div className="rounded-xl border border-line/15 bg-canvas/35 p-3">
            <p className="text-xs text-ink-3">All-step target total</p>
            <p className="mt-1 text-lg font-bold tabular-nums text-ink">${money(TOTAL_TARGET)}</p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold text-ink">Your 11-trade checklist</h3>
          <p className="text-xs text-ink-3">Select each checkbox as you complete the corresponding step.</p>
        </div>
        <button type="button" onClick={resetChallenge} disabled={completedCount === 0}
          className="inline-flex items-center gap-2 rounded-xl border border-line/20 px-3 py-2 text-xs font-semibold text-ink-2 transition-colors hover:border-down/40 hover:text-down disabled:cursor-not-allowed disabled:opacity-40">
          <RotateCcw className="h-3.5 w-3.5" /> Reset challenge
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {STEPS.map((step) => {
          const isDone = completedSet.has(step.trade);
          return (
            <label key={step.trade}
              className={`hud-panel flex cursor-pointer items-center gap-3 rounded-2xl border p-4 transition-all ${isDone ? 'border-up/45 bg-up/[0.07]' : 'border-line/15 bg-surface/[0.025] hover:border-accent/40'}`}>
              <input
                type="checkbox"
                checked={isDone}
                onChange={() => toggleStep(step.trade)}
                aria-label={`Mark trade ${step.trade} as completed`}
                className="h-6 w-6 shrink-0 cursor-pointer accent-emerald-400"
              />
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-ink-3">Trade {String(step.trade).padStart(2, '0')}</span>
                  {isDone && <Check className="h-4 w-4 text-up" aria-label="Completed" />}
                </span>
                <span className="mt-1 block text-lg font-bold tabular-nums text-ink">${money(step.amount)} <span className="text-xs font-medium text-ink-3">× 5</span></span>
                <span className="mt-0.5 flex items-center gap-1 text-xs text-ink-2">
                  <TrendingUp className="h-3 w-3 text-up" /> Target: <strong className="text-up">${money(step.target)}</strong>
                </span>
                <span className={`mt-2 block text-[10px] font-bold uppercase tracking-wider ${isDone ? 'text-up' : 'text-ink-3'}`}>
                  {isDone ? 'Completed' : 'Not completed'}
                </span>
              </span>
            </label>
          );
        })}
      </div>

      <div className="rounded-2xl border border-warn/25 bg-warn/[0.06] p-4 text-xs leading-relaxed text-ink-2">
        <p className="font-semibold text-ink">A discipline challenge, not a profit promise.</p>
        The figures and 11-step sequence reproduce the handwritten plan. Actual results are not guaranteed.
        Trading can result in loss; use appropriate risk limits and never increase position size just to keep the sequence going.
      </div>
      <p className="text-center text-[11px] text-ink-3">Progress is saved in this browser on this device for your signed-in account.</p>
    </section>
  );
}
