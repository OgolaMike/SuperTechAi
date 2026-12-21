import { isStale, TIMEFRAMES, ULTRA_FAST_CHART_TIMEFRAMES, type Asset, type TfState } from './sma';
import type { Direction, SignalLevels } from './signals';

export type Bias = 'Bullish' | 'Bearish' | 'Neutral' | 'No data';
export type Classification = 'Strong alignment' | 'Moderate alignment' | 'Early signal' | 'Counter-trend';

export type TimeframeRead = { label: string; bias: Bias; valid: boolean; agrees: boolean };

export type SuperSignal = {
  symbol: string;
  name: string;
  digits: number;
  timeframe: string;
  timeframeGranularity: number;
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
};

const ALL_ANALYSIS_TIMEFRAMES = [...ULTRA_FAST_CHART_TIMEFRAMES, ...TIMEFRAMES];
const SMA_PERIOD = 20;
const FRESH_SIGNAL_CANDLES = 8;
const NEUTRAL_BAND = 0.1;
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

function evaluateTimeframeSignal(
  asset: Asset,
  states: Record<number, TfState>,
  timeframe: (typeof ALL_ANALYSIS_TIMEFRAMES)[number],
  nowEpoch: number,
): SuperSignal | null {
  const primaryState = states[timeframe.granularity];
  const signal = primaryState?.latestSignal;
  if (!primaryState || !signal || signal.outcome.closed || isStale(primaryState, nowEpoch)) return null;
  if (nowEpoch - signal.signalEpoch > FRESH_SIGNAL_CANDLES * timeframe.granularity) return null;

  const expected = expectedBias(signal.direction);
  const readings = ALL_ANALYSIS_TIMEFRAMES.map((item) => {
    const state = states[item.granularity];
    const bias = state && !isStale(state, nowEpoch) ? biasOf(state) : ('No data' as Bias);
    return { label: item.label, valid: bias !== 'No data', bias };
  });
  const supporting = readings.filter((reading) => reading.label !== timeframe.label);
  const validSupporting = supporting.filter((reading) => reading.valid);
  const aligned = validSupporting.filter((reading) => reading.bias === expected).length;
  const opposing = validSupporting.filter((reading) => reading.bias !== 'Neutral' && reading.bias !== expected).length;
  const gradePercent = validSupporting.length
    ? Math.round((aligned / validSupporting.length) * 100)
    : 0;
  const classification: Classification = opposing > 0
    ? 'Counter-trend'
    : gradePercent >= 75 ? 'Strong alignment'
      : gradePercent >= 50 ? 'Moderate alignment' : 'Early signal';
  const confirmation = validSupporting
    .filter((reading) => reading.bias === expected)
    .map((reading) => ({
      label: reading.label,
      epoch: ALL_ANALYSIS_TIMEFRAMES.find((item) => item.label === reading.label)?.granularity ?? 0,
    }))
    .sort((a, b) => b.epoch - a.epoch)[0];
  const dailyBias = readings.find((reading) => reading.label === 'D1')?.bias ?? 'No data';
  const explanation = [
    `${timeframe.label} generated its own ${signal.direction} signal ${describeAge(nowEpoch - signal.signalEpoch)}.`,
    `${aligned} of ${validSupporting.length} other available timeframes currently agree; ${opposing} oppose the direction.`,
    `This timeframe's independent signal has a ${gradePercent}% cross-timeframe alignment grade. Its entry, stop-loss and targets are calculated from its own candle data.`,
    'Signal visibility is available on every timeframe. Automated execution remains separately gated to M30 and above; Break & Retest execution remains M30-only.',
  ].join(' ');

  return {
    symbol: asset.symbol,
    name: asset.name,
    digits: asset.digits,
    timeframe: timeframe.label,
    timeframeGranularity: timeframe.granularity,
    direction: signal.direction,
    classification,
    levels: signal.levels,
    dailyBias,
    agreeing: aligned + 1,
    validReads: validSupporting.length + 1,
    reads: readings.map((reading) => ({
      label: reading.label,
      bias: reading.bias,
      valid: reading.valid,
      agrees: reading.bias === expected,
    })),
    explanation,
    signalEpoch: signal.signalEpoch,
    gradePercent,
    confirmationTimeframe: confirmation?.label ?? timeframe.label,
    confirmationEpoch: confirmation?.epoch ?? signal.signalEpoch,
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
    for (const timeframe of ALL_ANALYSIS_TIMEFRAMES) {
      const signal = evaluateTimeframeSignal(asset, states, timeframe, nowEpoch);
      if (signal) signals.push(signal);
    }
  }
  return signals.sort(
    (a, b) =>
      CLASSIFICATION_RANK[a.classification] - CLASSIFICATION_RANK[b.classification] ||
      b.gradePercent - a.gradePercent ||
      b.signalEpoch - a.signalEpoch,
  );
}
