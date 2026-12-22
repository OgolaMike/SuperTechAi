import type { Candle } from '@/lib/deriv';
import type { SignalLevels } from '@/lib/signals';

export type BollingerOpportunityGrade = {
  score: number;
  grade: 'A+' | 'A' | 'B' | 'C' | 'D';
  label: string;
  bandwidthPercent: number;
  historicalPercentile: number;
  expansionRatio: number;
  targetRoomRatio: number;
  reasons: string[];
};

type BandSample = { width: number; widthPercent: number };

const BB_PERIOD = 20;
const BB_DEVIATION = 2.5;
const MAX_HISTORY = 100;

function bandSample(closes: number[]): BandSample | null {
  if (closes.length < BB_PERIOD) return null;
  const window = closes.slice(-BB_PERIOD);
  const mean = window.reduce((sum, value) => sum + value, 0) / BB_PERIOD;
  if (!Number.isFinite(mean) || mean === 0) return null;
  const variance = window.reduce((sum, value) => sum + (value - mean) ** 2, 0) / BB_PERIOD;
  const deviation = Math.sqrt(variance);
  const width = 2 * BB_DEVIATION * deviation;
  return Number.isFinite(width) ? { width, widthPercent: (width / Math.abs(mean)) * 100 } : null;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

/**
 * Ranks a confirmed signal using the existing 20-period, 2.5-deviation BB.
 * Only candles available when the signal is confirmed are considered. This
 * grades volatility opportunity; it does not change signal direction/levels.
 */
export function gradeBollingerOpportunity(
  candles: Candle[],
  signalEpoch: number,
  granularity: number,
  levels: SignalLevels,
): BollingerOpportunityGrade | null {
  const ordered = [...candles].filter((item) =>
    Number.isFinite(item.close) && Number.isFinite(item.epoch),
  ).sort((a, b) => a.epoch - b.epoch);
  let signalIndex = -1;
  for (let index = 0; index < ordered.length; index += 1) {
    if (ordered[index].epoch <= signalEpoch + granularity) signalIndex = index;
    else break;
  }
  if (signalIndex < BB_PERIOD + 20) return null;

  const samples: BandSample[] = [];
  for (let end = BB_PERIOD - 1; end <= signalIndex; end += 1) {
    const sample = bandSample(ordered.slice(end - BB_PERIOD + 1, end + 1).map((item) => item.close));
    if (sample) samples.push(sample);
  }
  if (samples.length < 21) return null;

  const current = samples[samples.length - 1];
  const history = samples.slice(0, -1);
  const percentileWindow = history.slice(-MAX_HISTORY);
  const belowOrEqual = percentileWindow.filter((item) => item.widthPercent <= current.widthPercent).length;
  const historicalPercentile = (belowOrEqual / percentileWindow.length) * 100;
  const recentWidths = history.slice(-5).map((item) => item.width);
  const recentAverage = recentWidths.reduce((sum, value) => sum + value, 0) / recentWidths.length;
  const expansionRatio = recentAverage > 0 ? current.width / recentAverage : 1;

  const squeezeHistory = history.slice(-20);
  const baselineWidths = history.slice(0, -20).map((item) => item.widthPercent).sort((a, b) => a - b);
  const squeezeThreshold = baselineWidths.length
    ? baselineWidths[Math.floor((baselineWidths.length - 1) * 0.35)]
    : 0;
  const priorSqueeze = squeezeHistory.length === 20 && baselineWidths.length >= 10
    && squeezeHistory.reduce((sum, item) => sum + item.widthPercent, 0) / squeezeHistory.length <= squeezeThreshold;
  const squeezeBreakout = priorSqueeze && expansionRatio >= 1.1;

  const targetDistance = Math.abs(levels.tp2 - levels.entry);
  const targetRoomRatio = current.width > 0 ? targetDistance / current.width : 0;
  const riskDistance = Math.abs(levels.entry - levels.stopLoss);
  const rewardRisk = riskDistance > 0 ? targetDistance / riskDistance : 0;

  const widthScore = clamp(historicalPercentile / 100, 0, 1) * 30;
  const expansionScore = clamp((expansionRatio - 0.85) / 0.65, 0, 1) * 25;
  const squeezeScore = squeezeBreakout ? 20 : 0;
  const roomScore = clamp(1 - Math.abs(targetRoomRatio - 0.5) / 0.5, 0, 1) * 10;
  const rewardRiskScore = clamp(rewardRisk / 2, 0, 1) * 15;
  const score = Math.round(widthScore + expansionScore + squeezeScore + roomScore + rewardRiskScore);

  const grade: BollingerOpportunityGrade['grade'] = score >= 85 ? 'A+'
    : score >= 75 ? 'A'
    : score >= 65 ? 'B'
    : score >= 50 ? 'C'
    : 'D';
  const label = grade === 'A+' ? 'Exceptional volatility setup'
    : grade === 'A' ? 'High movement potential'
    : grade === 'B' ? 'Good movement potential'
    : grade === 'C' ? 'Moderate movement potential'
    : 'Limited movement potential';

  const reasons = [
    historicalPercentile >= 75 ? 'Bands are wider than most recent conditions' : historicalPercentile <= 30 ? 'Bands remain relatively compressed' : 'Band width is near its normal range',
    expansionRatio >= 1.15 ? 'Volatility is expanding' : expansionRatio <= 0.9 ? 'Volatility is contracting' : 'Volatility is steady',
    squeezeBreakout ? 'Squeeze-to-expansion pattern detected' : 'No confirmed squeeze breakout',
    rewardRisk >= 2 ? 'TP2 offers at least 2:1 theoretical reward-to-risk' : 'TP2 reward-to-risk is below 2:1',
  ];

  return {
    score,
    grade,
    label,
    bandwidthPercent: current.widthPercent,
    historicalPercentile: Math.round(historicalPercentile),
    expansionRatio: Number(expansionRatio.toFixed(2)),
    targetRoomRatio: Number(targetRoomRatio.toFixed(2)),
    reasons,
  };
}
