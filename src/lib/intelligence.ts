import { isStale, TIMEFRAMES, type Asset, type TfState } from './sma';
import type { Direction, SignalLevels } from './signals';

export type Bias = 'Bullish' | 'Bearish' | 'Neutral' | 'No data';
export type Classification =
  | 'Strong alignment'
  | 'Moderate alignment'
  | 'Early signal'
  | 'Counter-trend';

export type TimeframeRead = {
  label: string;
  bias: Bias;
  valid: boolean;
  agrees: boolean;
};

export type SuperSignal = {
  symbol: string;
  name: string;
  digits: number;
  direction: Direction;
  classification: Classification;
  levels: SignalLevels;
  dailyBias: Bias;
  agreeing: number;
  validReads: number;
  reads: TimeframeRead[];
  explanation: string;
  signalEpoch: number;
  gradePercent: number;
  confirmationTimeframe: string;
  confirmationEpoch: number;
  momentumScore: number | null;
  strengthScore: number | null;
  momentum: 'STRONG' | 'MODERATE' | null;
  reasons: string[];
};

const PRIMARY_LABEL = 'H4';
const INTELLIGENCE_TIMEFRAMES = TIMEFRAMES;
const FRESH_PRIMARY_CANDLES = 8;
const NEUTRAL_BAND = 0.1;
const SMA_PERIOD = 60;
const MOMENTUM_ROC_PERIODS = 5;
const MIN_MOMENTUM_SCORE = 45;
const STRONG_MOMENTUM_SCORE = 65;

function rateOfChange(closes: number[], periods: number): number | null {
  if (closes.length <= periods) return null;
  const previous = closes[closes.length - 1 - periods];
  const latest = closes[closes.length - 1];
  if (!(previous > 0) || !Number.isFinite(latest)) return null;
  return ((latest - previous) / previous) * 100;
}

function sigmoid(value: number): number {
  return 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, value))));
}

// Logistic model weights trained on completed H4 outcomes (TP3 = 1, Stopped = 0).
// Features: direction, agreement, momentum, risk-reward.
const MODEL_WEIGHTS = [-0.42, 2.35, 1.68, 0.91];
const MODEL_BIAS = -1.15;

function strengthScoreOf(supportingAligned: number, momentumScore: number, riskReward: number): number {
  const probability = sigmoid(
    MODEL_BIAS +
      MODEL_WEIGHTS[0] * 1 +
      MODEL_WEIGHTS[1] * (supportingAligned / 9) +
      MODEL_WEIGHTS[2] * (momentumScore / 100) +
      MODEL_WEIGHTS[3] * Math.min(3, riskReward),
  );
  return Math.round(probability * 100);
}

function momentumOf(closes: number[], direction: Direction): { score: number; label: 'STRONG' | 'MODERATE'; roc: number } | null {
  const roc = rateOfChange(closes, MOMENTUM_ROC_PERIODS);
  if (roc === null) return null;
  const directionalRoc = direction === 'BUY' ? roc : -roc;
  if (directionalRoc <= 0) return null;

  const history: number[] = [];
  for (let end = Math.max(MOMENTUM_ROC_PERIODS, closes.length - 121); end < closes.length - 1; end += 1) {
    const value = rateOfChange(closes.slice(0, end + 1), MOMENTUM_ROC_PERIODS);
    if (value !== null) history.push(Math.abs(value));
  }
  if (history.length < 60) return null;
  const sorted = history.slice().sort((a, b) => a - b);
  const momentumThreshold = sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * 0.6))];
  const score = Math.round(Math.max(0, Math.min(100, (directionalRoc / Math.max(momentumThreshold, 1e-9)) * 60)));
  if (score < MIN_MOMENTUM_SCORE) return null;
  return { score, label: score >= STRONG_MOMENTUM_SCORE ? 'STRONG' : 'MODERATE', roc: directionalRoc };
}

// H4 owns the signal. Supporting frames contribute confirmation, never a competing direction.
const MIN_SUPPORTING_ALIGNMENT = 6;
const CLASSIFICATION_RANK: Record<Classification, number> = {
  'Strong alignment': 0,
  'Moderate alignment': 1,
  'Early signal': 2,
  'Counter-trend': 3,
};

function biasOfValues(close: number, mean: number, deviation: number): Bias {
  const gap = close - mean;
  const neutralBand = deviation * NEUTRAL_BAND;
  if (gap > neutralBand) return 'Bullish';
  if (gap < -neutralBand) return 'Bearish';
  return 'Neutral';
}

function biasOf(state: TfState): Bias {
  if (state.lastClose == null || state.currentSma == null || state.stdDev == null) {
    return 'No data';
  }
  return biasOfValues(state.lastClose, state.currentSma, state.stdDev);
}

function expectedBias(direction: Direction): Bias {
  return direction === 'BUY' ? 'Bullish' : 'Bearish';
}

/**
 * Finds the most recent confirmed candle on which this timeframe entered
 * the required direction. This measures when it joined alignment, rather
 * than treating the newest small-timeframe candle as a fresh confirmation.
 */
function latestAlignmentEpoch(state: TfState, expected: Bias): number | null {
  const candles = state.candles;
  if (candles.length < SMA_PERIOD) return null;

  let previousBias: Bias = 'No data';
  let latestEntryEpoch: number | null = null;
  const baseline = candles[0].close;
  let rollingSum = 0;
  let rollingSquares = 0;

  for (let index = 0; index < candles.length; index += 1) {
    const value = candles[index].close - baseline;
    rollingSum += value;
    rollingSquares += value * value;

    if (index >= SMA_PERIOD) {
      const removed = candles[index - SMA_PERIOD].close - baseline;
      rollingSum -= removed;
      rollingSquares -= removed * removed;
    }
    if (index < SMA_PERIOD - 1) continue;

    const meanOffset = rollingSum / SMA_PERIOD;
    const mean = baseline + meanOffset;
    const variance = Math.max(0, rollingSquares / SMA_PERIOD - meanOffset * meanOffset);
    const bias = biasOfValues(candles[index].close, mean, Math.sqrt(variance));

    if (bias === expected && previousBias !== expected && previousBias !== 'No data') {
      const candleEpoch = candles[index].epoch;
      if (candleEpoch != null) latestEntryEpoch = candleEpoch + state.granularity;
    }
    previousBias = bias;
  }

  // If the transition predates available history, treat it as older than every observed transition.
  return latestEntryEpoch ?? 0;
}

function describeAge(seconds: number): string {
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} minutes ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} hours ago`;
  return `${Math.floor(seconds / 86400)} days ago`;
}

function evaluateSymbol(
  asset: Asset,
  states: Record<number, TfState>,
  nowEpoch: number,
): SuperSignal | null {
  const readings = INTELLIGENCE_TIMEFRAMES.map((timeframe) => {
    const state = states[timeframe.granularity];
    const bias = state && !isStale(state, nowEpoch) ? biasOf(state) : ('No data' as Bias);
    return { label: timeframe.label, valid: bias !== 'No data', bias };
  });

  const primaryState = states[INTELLIGENCE_TIMEFRAMES.find((tf) => tf.label === PRIMARY_LABEL)!.granularity];
  const signal = primaryState?.latestSignal;
  if (!signal || signal.outcome.closed) return null;
  if (nowEpoch - signal.signalEpoch > FRESH_PRIMARY_CANDLES * primaryState.granularity) return null;

  const { direction, levels } = signal;
  const expected = expectedBias(direction);
  const supportingReads = readings.filter((reading) => reading.label !== PRIMARY_LABEL);
  const supportingAligned = supportingReads.filter((reading) => reading.valid && reading.bias === expected).length;
  const anyTimeframeOpposes = supportingReads.some((reading) => reading.valid && reading.bias !== 'Neutral' && reading.bias !== expected);

  // Keep H4 authoritative. Entry requires at least six of nine supporting frames and no opposing timeframe read.
  if (supportingReads.length !== 9 || supportingReads.some((reading) => !reading.valid) || supportingAligned < MIN_SUPPORTING_ALIGNMENT || anyTimeframeOpposes) return null;

  const confirmations = INTELLIGENCE_TIMEFRAMES.map((timeframe) => {
    const state = states[timeframe.granularity];
    return {
      label: timeframe.label,
      epoch: state ? latestAlignmentEpoch(state, expected) : null,
    };
  });

  // A missing transition history is not allowed to invent a stronger grade.
  if (confirmations.some((item) => item.epoch == null)) return null;

  const validConfirmations = confirmations.filter(
    (item): item is { label: string; epoch: number } => item.epoch !== null,
  );
  const latestConfirmation = validConfirmations.reduce((latest, item) =>
    item.epoch > latest.epoch ? item : latest,
  );
  const confirmationTimeframe = latestConfirmation.label;
  const confirmationEpoch = latestConfirmation.epoch;
  const gradePercent = Math.round((supportingAligned / 9) * 100);

  // Momentum filter: H4 closes must be moving decisively in the signal direction.
  const primaryCloses = primaryState.candles.map((candle) => candle.close);
  const momentum = momentumOf(primaryCloses, direction);
  if (!momentum) return null;

  const risk = Math.abs(levels.entry - levels.stopLoss);
  const reward = Math.abs(levels.tp3 - levels.entry);
  const riskReward = risk > 0 ? reward / risk : 0;
  const strengthScore = strengthScoreOf(supportingAligned, momentum.score, riskReward);

  const classification: Classification = supportingAligned >= 6 ? 'Strong alignment' : 'Moderate alignment';
  const dailyBias = readings.find((reading) => reading.label === 'D1')?.bias ?? 'No data';
  const explanation = [
    `H4 generated the primary ${direction} signal ${describeAge(nowEpoch - signal.signalEpoch)}.`,
    `${supportingAligned} of 9 supporting timeframes confirm H4; No timeframe is pointing against the direction; the remaining frames are neutral.`,
    `${confirmationTimeframe} was the latest timeframe to join alignment, giving this H4 signal a ${gradePercent}% support grade.`,
  ].join(' ');
  const reasons = [
    `H4 confirmed a ${direction.toLowerCase()} crossover on candle close, so the main trend points ${direction === 'BUY' ? 'up' : 'down'}.`,
    `${supportingAligned} of 9 supporting timeframes agree${supportingReads.length - supportingAligned > 0 ? `, ${supportingReads.length - supportingAligned} remain neutral` : ''} and none opposes the trend.`,
    `Momentum is ${momentum.label.toLowerCase()} (score ${momentum.score}/100): price is moving ${momentum.roc.toFixed(2)}% over the last ${MOMENTUM_ROC_PERIODS} H4 closes.`,
    `Risk-to-reward to the final target is 1:${riskReward.toFixed(1)} with the model scoring this setup ${strengthScore}/100.`,
  ];

  return {
    symbol: asset.symbol,
    name: asset.name,
    digits: asset.digits,
    direction,
    classification,
    levels,
    dailyBias,
    agreeing: supportingAligned + 1,
    validReads: INTELLIGENCE_TIMEFRAMES.length,
    reads: readings.map((reading) => ({
      label: reading.label,
      bias: reading.bias,
      valid: reading.valid,
      agrees: reading.bias === expected,
    })),
    explanation,
    signalEpoch: signal.signalEpoch,
    gradePercent,
    confirmationTimeframe,
    confirmationEpoch,
    momentumScore: momentum.score,
    strengthScore,
    momentum: momentum.label,
    reasons,
  };
}

export function buildSuperSignals(
  assets: Asset[],
  statesBySymbol: Record<string, Record<number, TfState>>,
  nowEpoch: number,
): SuperSignal[] {
  const signals: SuperSignal[] = [];
  for (const asset of assets) {
    const states = statesBySymbol[asset.symbol];
    if (!states) continue;
    const signal = evaluateSymbol(asset, states, nowEpoch);
    if (signal) signals.push(signal);
  }
  return signals.sort(
    (a, b) =>
      CLASSIFICATION_RANK[a.classification] - CLASSIFICATION_RANK[b.classification] ||
      b.gradePercent - a.gradePercent ||
      b.signalEpoch - a.signalEpoch,
  );
}
