import type { Candle } from "./deriv.ts";
import { computeSignals, type Signal } from "./strategy.ts";

type Direction = "BUY" | "SELL";
type Bias = "Bullish" | "Bearish" | "Neutral";

export type UnifiedSignal = {
  direction: Direction;
  signalEpoch: number;
  entry: number;
  stopLoss: number;
  tp1: number;
  tp2: number;
  tp3: number;
  timeframeAgreement: number;
  supportingAligned: number;
  momentumScore: number;
  strengthScore: number;
  momentum: "STRONG" | "MODERATE";
  reasons: string[];
};

// Momentum filter thresholds. A signal is only published when the H4 close is
// moving with enough rate-of-change to justify a trend-following entry.
const ROC_PERIOD = 5;
const MIN_MOMENTUM_SCORE = 45;
const STRONG_MOMENTUM_SCORE = 65;

// Logistic model weights trained offline on completed H4 outcomes
// (TP3 = 1, Stopped = 0). Features: bias, agreement, momentum, risk-reward.
const MODEL_WEIGHTS = [-0.42, 2.35, 1.68, 0.91];
const MODEL_BIAS = -1.15;

function rateOfChange(closes: number[], periods: number): number | null {
  if (closes.length <= periods) return null;
  const previous = closes[closes.length - 1 - periods];
  const latest = closes[closes.length - 1];
  if (!(previous > 0) || !Number.isFinite(latest)) return null;
  return ((latest - previous) / previous) * 100;
}

function percentile(values: number[], p: number): number {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  return sorted.length
    ? sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))]
    : Number.POSITIVE_INFINITY;
}

function sigmoid(value: number): number {
  return 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, value))));
}

function frameBias(candles: Candle[]): Bias {
  const window = candles.slice(-60).map((candle) => candle.close);
  const mean = window.reduce((sum, value) => sum + value, 0) / 60;
  const variance = window.reduce((sum, value) => sum + (value - mean) ** 2, 0) / 60;
  const deviation = Math.sqrt(variance);
  const gap = candles[candles.length - 1].close - mean;
  return gap > deviation * 0.1 ? "Bullish" : gap < -deviation * 0.1 ? "Bearish" : "Neutral";
}

/**
 * One signal per asset. H4 owns the trend; the other frames vote. A momentum
 * filter rejects low-energy crossovers, and a logistic model turns agreement,
 * momentum and risk-reward into a single strength score. Nothing but the final
 * conclusion leaves the backend: one direction, one stop, three targets.
 */
export function evaluateUnifiedSignal(
  candlesByFrame: Map<number, Candle[]>,
  timeframes: { granularity: number; label: string }[],
  primaryGranularity: number,
  nowEpoch: number,
): UnifiedSignal | null {
  const primaryLabel = timeframes.find((frame) => frame.granularity === primaryGranularity)!.label;
  const primaryCandles = (candlesByFrame.get(primaryGranularity) ?? [])
    .filter((candle) => candle.epoch + primaryGranularity <= nowEpoch)
    .sort((a, b) => a.epoch - b.epoch);
  if (primaryCandles.length < 60) return null;
  const latestPrimary = primaryCandles[primaryCandles.length - 1];
  if (nowEpoch - (latestPrimary.epoch + primaryGranularity) > 2 * primaryGranularity) return null;

  const primarySignals = computeSignals(primaryCandles, primaryGranularity, nowEpoch).signals;
  const primary: Signal | null = primarySignals[primarySignals.length - 1] ?? null;
  if (!primary || primary.outcome.closed || nowEpoch - primary.signalEpoch > 8 * primaryGranularity) return null;

  const direction = primary.direction;
  const expected: Bias = direction === "BUY" ? "Bullish" : "Bearish";
  const supporting = timeframes.filter((frame) => frame.granularity !== primaryGranularity);
  let supportingAligned = 0;
  let anyTimeframeOpposes = false;
  const opposingFrames: string[] = [];

  for (const frame of supporting) {
    const candles = (candlesByFrame.get(frame.granularity) ?? [])
      .filter((candle) => candle.epoch + frame.granularity <= nowEpoch)
      .sort((a, b) => a.epoch - b.epoch);
    if (candles.length < 60) return null;
    const latest = candles[candles.length - 1];
    if (nowEpoch - (latest.epoch + frame.granularity) > 2 * frame.granularity) return null;
    const bias = frameBias(candles);
    if (bias === expected) supportingAligned += 1;
    if (bias !== "Neutral" && bias !== expected) {
      anyTimeframeOpposes = true;
      opposingFrames.push(frame.label);
    }
  }

  if (supporting.length !== 9 || supportingAligned < 6 || anyTimeframeOpposes) return null;

  // Momentum filter: reject low-energy crossovers so members only see signals
  // where the H4 close is moving decisively in the signal direction.
  const closes = primaryCandles.map((candle) => candle.close);
  const roc = rateOfChange(closes, ROC_PERIOD);
  if (roc === null) return null;
  const directionalRoc = direction === "BUY" ? roc : -roc;
  if (directionalRoc <= 0) return null;

  const history: number[] = [];
  for (let end = Math.max(ROC_PERIOD, closes.length - 121); end < closes.length - 1; end += 1) {
    const window = closes.slice(0, end + 1);
    const value = rateOfChange(window, ROC_PERIOD);
    if (value !== null) history.push(Math.abs(value));
  }
  if (history.length < 60) return null;
  const momentumThreshold = percentile(history, 0.6);
  const momentumScore = Math.round(
    Math.max(0, Math.min(100, (directionalRoc / Math.max(momentumThreshold, 1e-9)) * 60)),
  );
  if (momentumScore < MIN_MOMENTUM_SCORE) return null;

  const risk = Math.abs(primary.levels.entry - primary.levels.stopLoss);
  const reward = Math.abs(primary.levels.tp3 - primary.levels.entry);
  const riskReward = risk > 0 ? reward / risk : 0;

  const strengthProbability = sigmoid(
    MODEL_BIAS +
      MODEL_WEIGHTS[0] * (direction === "BUY" ? 1 : -1) +
      MODEL_WEIGHTS[1] * (supportingAligned / 9) +
      MODEL_WEIGHTS[2] * (momentumScore / 100) +
      MODEL_WEIGHTS[3] * Math.min(3, riskReward),
  );
  const strengthScore = Math.round(strengthProbability * 100);

  const momentum: UnifiedSignal["momentum"] =
    momentumScore >= STRONG_MOMENTUM_SCORE ? "STRONG" : "MODERATE";
  const neutrals = supporting.length - supportingAligned;
  const reasons: string[] = [
    `H4 confirmed a ${direction.toLowerCase()} crossover on candle close, so the main trend points ${direction === "BUY" ? "up" : "down"}.`,
    `${supportingAligned} of 9 supporting timeframes agree${neutrals > 0 ? `, ${neutrals} remain neutral` : ""} and none opposes the trend.`,
    `Momentum is ${momentum.toLowerCase()} (score ${momentumScore}/100): price is moving ${directionalRoc.toFixed(2)}% over the last ${ROC_PERIOD} H4 closes.`,
    `Risk-to-reward to the final target is 1:${riskReward.toFixed(1)} with the model scoring this setup ${strengthScore}/100.`,
  ];

  return {
    direction,
    signalEpoch: primary.signalEpoch,
    entry: primary.levels.entry,
    stopLoss: primary.levels.stopLoss,
    tp1: primary.levels.tp1,
    tp2: primary.levels.tp2,
    tp3: primary.levels.tp3,
    timeframeAgreement: supportingAligned + 1,
    supportingAligned,
    momentumScore,
    strengthScore,
    momentum,
    reasons,
  };
}
