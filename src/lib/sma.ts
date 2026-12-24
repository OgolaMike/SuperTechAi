import type { Candle } from './deriv';
import { buildLevels, evaluateOutcome, type Direction, type Signal } from './signals';
import { formatLocalDateTime } from './localTime';

export type Timeframe = {
  granularity: number;
  label: string;
  role: string;
  candleCount: number;
};

const CHART_HISTORY_CANDLES = 1440;

export const OFFICIAL_TIMEFRAMES: Timeframe[] = [
  { granularity: 60, label: 'M1', role: 'Full signal analysis · 1-minute candles', candleCount: CHART_HISTORY_CANDLES },
  { granularity: 300, label: 'M5', role: 'Full signal analysis · 5-minute candles', candleCount: CHART_HISTORY_CANDLES },
  { granularity: 900, label: 'M15', role: 'Full signal analysis · 15-minute candles', candleCount: CHART_HISTORY_CANDLES },
  { granularity: 1800, label: 'M30', role: 'Market structure and confirmation', candleCount: CHART_HISTORY_CANDLES },
  { granularity: 3600, label: 'H1', role: 'Short-term confirmation', candleCount: CHART_HISTORY_CANDLES },
  { granularity: 7200, label: 'H2', role: 'Short-term structure', candleCount: CHART_HISTORY_CANDLES },
  { granularity: 10800, label: 'H3', role: 'Intermediate structure', candleCount: CHART_HISTORY_CANDLES },
  { granularity: 14400, label: 'H4', role: 'Primary signal timeframe', candleCount: CHART_HISTORY_CANDLES },
  { granularity: 21600, label: 'H6', role: 'Higher-timeframe confirmation', candleCount: CHART_HISTORY_CANDLES },
  { granularity: 28800, label: 'H8', role: 'Higher-timeframe trend', candleCount: CHART_HISTORY_CANDLES },
  { granularity: 43200, label: 'H12', role: 'Major market context', candleCount: CHART_HISTORY_CANDLES },
  { granularity: 86400, label: 'D1', role: 'Daily market context', candleCount: CHART_HISTORY_CANDLES },
  { granularity: 604800, label: 'W1', role: 'Highest timeframe · weekly bias', candleCount: CHART_HISTORY_CANDLES },
  { granularity: 2678400, label: '1M', role: 'Monthly market context', candleCount: CHART_HISTORY_CANDLES },
  { granularity: 7948800, label: '3M', role: 'Quarterly market context', candleCount: CHART_HISTORY_CANDLES },
  { granularity: 15897600, label: '6M', role: 'Half-year market context', candleCount: CHART_HISTORY_CANDLES },
  { granularity: 31622400, label: '12M', role: 'Annual market context', candleCount: CHART_HISTORY_CANDLES },
];

export const FAST_TIMEFRAMES: Timeframe[] = [
  { granularity: 10, label: 'S10', role: 'Full signal analysis · 10-second candles · execution disabled', candleCount: 1500 },
  { granularity: 15, label: 'S15', role: 'Full signal analysis · 15-second candles · execution disabled', candleCount: 1500 },
  { granularity: 30, label: 'S30', role: 'Full signal analysis · 30-second candles · execution disabled', candleCount: 1500 },
];

// Every configured timeframe receives full analysis; execution eligibility is gated separately at M30.
export const TIMEFRAMES: Timeframe[] = [...FAST_TIMEFRAMES, ...OFFICIAL_TIMEFRAMES];
export const ULTRA_FAST_CHART_TIMEFRAMES: Timeframe[] = [
  { granularity: 1, label: 'S1', role: 'Full signal analysis · 1-second candles · execution disabled', candleCount: 1500 },
  { granularity: 5, label: 'S5', role: 'Full signal analysis · 5-second candles · execution disabled', candleCount: 1500 },
];
export const CHART_ONLY_TIMEFRAMES: Timeframe[] = [...FAST_TIMEFRAMES, ...ULTRA_FAST_CHART_TIMEFRAMES];


export const NATIVE_TIMEFRAME_GRANULARITIES = new Set([60, 300, 900, 1800, 3600, 14400, 28800, 86400]);

// Build H2/H3/H6/H12 from complete hourly candles and W1 from complete daily candles.
// Completed buckets require every hourly candle; the current bucket may remain partial/live.
export function aggregateHourlyCandles(hourly: Candle[], targetGranularity: number, nowEpoch = Math.floor(Date.now() / 1000)): Candle[] {
  const hoursPerCandle = targetGranularity / 3600;
  if (!Number.isInteger(hoursPerCandle) || hoursPerCandle < 2) return [];
  const buckets = new Map<number, Candle[]>();
  for (const candle of hourly) {
    const bucketEpoch = Math.floor(candle.epoch / targetGranularity) * targetGranularity;
    const bucket = buckets.get(bucketEpoch) ?? [];
    bucket.push(candle);
    buckets.set(bucketEpoch, bucket);
  }
  const currentBucket = Math.floor(nowEpoch / targetGranularity) * targetGranularity;
  return [...buckets.entries()].sort((a, b) => a[0] - b[0]).flatMap(([epoch, items]) => {
    const ordered = items.sort((a, b) => a.epoch - b.epoch);
    const isCurrent = epoch === currentBucket;
    if (!isCurrent && ordered.length !== hoursPerCandle) return [];
    if (ordered.length === 0) return [];
    return [{
      epoch,
      open: ordered[0].open,
      high: Math.max(...ordered.map((item) => item.high)),
      low: Math.min(...ordered.map((item) => item.low)),
      close: ordered[ordered.length - 1].close,
      symbol: ordered[0].symbol,
    }];
  });
}

export function aggregateDailyCandles(daily: Candle[], targetGranularity: number): Candle[] {
  const daysPerCandle = targetGranularity / 86400;
  if (!Number.isInteger(daysPerCandle) || daysPerCandle < 2) return [];
  const buckets = new Map<number, Candle[]>();
  for (const candle of daily) {
    const weekOffset = targetGranularity === 604800 ? 3 * 86400 : 0;
    const epoch = Math.floor((candle.epoch + weekOffset) / targetGranularity) * targetGranularity - weekOffset;
    const bucket = buckets.get(epoch) ?? [];
    bucket.push(candle);
    buckets.set(epoch, bucket);
  }
  return [...buckets.entries()].sort((a, b) => a[0] - b[0]).flatMap(([epoch, items]) => {
    const ordered = items.sort((a, b) => a.epoch - b.epoch);
    if (ordered.length !== daysPerCandle || ordered.some((candle, index) => candle.epoch !== epoch + index * 86400)) return [];
    return [{
      epoch,
      open: ordered[0].open,
      high: Math.max(...ordered.map((item) => item.high)),
      low: Math.min(...ordered.map((item) => item.low)),
      close: ordered[ordered.length - 1].close,
      symbol: ordered[0].symbol,
    }];
  });
}

// Aggregate only complete UTC calendar periods. The nominal granularity values
// are conservative freshness windows; bucket boundaries follow real calendar months.
export function aggregateCalendarMonthCandles(daily: Candle[], monthsPerCandle: number): Candle[] {
  if (![1, 3, 6, 12].includes(monthsPerCandle)) return [];
  const buckets = new Map<number, Candle[]>();
  for (const candle of daily) {
    const date = new Date(candle.epoch * 1000);
    const monthIndex = date.getUTCFullYear() * 12 + date.getUTCMonth();
    const bucketMonth = Math.floor(monthIndex / monthsPerCandle) * monthsPerCandle;
    const year = Math.floor(bucketMonth / 12);
    const month = bucketMonth % 12;
    const epoch = Math.floor(Date.UTC(year, month, 1) / 1000);
    const bucket = buckets.get(epoch) ?? [];
    bucket.push(candle);
    buckets.set(epoch, bucket);
  }
  const now = new Date();
  const currentMonthIndex = now.getUTCFullYear() * 12 + now.getUTCMonth();
  const currentBucketMonth = Math.floor(currentMonthIndex / monthsPerCandle) * monthsPerCandle;
  const currentEpoch = Math.floor(Date.UTC(Math.floor(currentBucketMonth / 12), currentBucketMonth % 12, 1) / 1000);
  return [...buckets.entries()].sort((a, b) => a[0] - b[0]).flatMap(([epoch, items]) => {
    if (epoch >= currentEpoch) return [];
    const ordered = items.sort((a, b) => a.epoch - b.epoch);
    const start = new Date(epoch * 1000);
    const nextEpoch = Math.floor(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + monthsPerCandle, 1) / 1000);
    const expectedDays = Math.round((nextEpoch - epoch) / 86400);
    if (ordered.length !== expectedDays || ordered.some((item, index) => item.epoch !== epoch + index * 86400)) return [];
    return [{
      epoch,
      open: ordered[0].open,
      high: Math.max(...ordered.map((item) => item.high)),
      low: Math.min(...ordered.map((item) => item.low)),
      close: ordered[ordered.length - 1].close,
      symbol: ordered[0].symbol,
    }];
  });
}

export type Asset = {
  symbol: string;
  name: string;
  fullName: string;
  digits: number;
  exchange?: 'DERIV' | 'BINANCE';
  market?: string;
};

export const DEFAULT_ASSET = 'R_25';
export const MAX_MONITORED_ASSETS = 1;

export const STRATEGY_PERIOD = 360;
const SMA_PERIOD = STRATEGY_PERIOD;
const BB_DEVIATION = 2.5;

export type TfState = {
  granularity: number;
  label: string;
  role: string;
  candles: Candle[];
  chartCandles: Candle[];
  signals: Signal[];
  latestSignal: Signal | null;
  currentSma: number | null;
  stdDev: number | null;
  lastClose: number | null;
  bbHigh: number | null;
  bbLow: number | null;
  updatedEpoch: number | null;
};

export function emptyTfState(timeframe: Timeframe): TfState {
  return {
    granularity: timeframe.granularity,
    label: timeframe.label,
    role: timeframe.role,
    candles: [],
    chartCandles: [],
    signals: [],
    latestSignal: null,
    currentSma: null,
    stdDev: null,
    lastClose: null,
    bbHigh: null,
    bbLow: null,
    updatedEpoch: null,
  };
}

// A timeframe is stale when its newest confirmed candle is more than two periods old.
export function isStale(state: TfState, nowEpoch: number): boolean {
  if (state.updatedEpoch == null) return true;
  return nowEpoch - (state.updatedEpoch + state.granularity) > 2 * state.granularity;
}

type Stats = { mean: number | null; deviation: number | null };

function rollingStats(values: number[], period: number): Stats[] {
  return values.map((_, index) => {
    if (index < period - 1) return { mean: null, deviation: null };
    const window = values.slice(index - period + 1, index + 1);
    const mean = window.reduce((sum, value) => sum + value, 0) / period;
    const variance = window.reduce((sum, value) => sum + Math.pow(value - mean, 2), 0) / period;
    return { mean, deviation: Math.sqrt(variance) };
  });
}

// Signals follow the simple rule: a confirmed close above SMA360 is BUY; below is SELL.
// Emit a fresh signal when the direction changes, avoiding duplicate alerts on every candle.

// M15 is the minimum timeframe eligible for automation.
// Lower intervals still receive full dashboard analysis, while persisted history
// and notifications apply their separate M30 noise/storage threshold.
export const MIN_SIGNAL_GRANULARITY = 900;

// Only candles whose period has fully closed are used; the forming candle is ignored.
export function computeTfState(timeframe: Timeframe, candles: Candle[], nowEpoch: number): TfState {
  const orderedCandles = [...candles].sort((a, b) => a.epoch - b.epoch);
  const confirmed = orderedCandles.filter((candle) => candle.epoch + timeframe.granularity <= nowEpoch);

  // Every timeframe receives independent SMA360, Bollinger, crossover, and
  // outcome calculations. A signal's timeframe remains explicit in its state.
  const stats = rollingStats(confirmed.map((candle) => candle.close), SMA_PERIOD);
  const signals: Signal[] = [];

  // Detect only a real confirmed close-through of SMA360.
  // Interpolate the crossing point between the two confirmed closes so entry is
  // fixed at the cross itself, not delayed to the later candle close.
  for (let i = SMA_PERIOD; i < confirmed.length; i += 1) {
    const previous = stats[i - 1];
    const current = stats[i];
    if (previous.mean == null || previous.deviation == null || current.mean == null || current.deviation == null) continue;

    const previousGap = confirmed[i - 1].close - previous.mean;
    const currentGap = confirmed[i].close - current.mean;
    const direction: Direction | null = previousGap <= 0 && currentGap > 0
      ? 'BUY'
      : previousGap >= 0 && currentGap < 0
        ? 'SELL'
        : null;
    if (!direction) continue;

    const denominator = previousGap - currentGap;
    if (denominator === 0) continue;
    const fraction = Math.max(0, Math.min(1, previousGap / denominator));
    const entry = confirmed[i - 1].close + (confirmed[i].close - confirmed[i - 1].close) * fraction;
    const meanAtCross = previous.mean + (current.mean - previous.mean) * fraction;
    const deviationAtCross = previous.deviation + (current.deviation - previous.deviation) * fraction;
    const levels = buildLevels(direction, meanAtCross, deviationAtCross, entry);
    if (!levels) continue;

    signals.push({
      direction,
      signalEpoch: Math.floor(confirmed[i - 1].epoch + timeframe.granularity * fraction),
      levels,
      // Include the forming candle after the signal candle. Its high/low are
      // refreshed by live ticks, allowing TP/SL hits to register before close.
      outcome: evaluateOutcome(direction, levels, orderedCandles.filter((candle) => candle.epoch > confirmed[i].epoch)),
    });
  }

  const lastIndex = confirmed.length - 1;
  const latest = stats[lastIndex];
  const hasBands = latest?.mean != null && latest.deviation != null;

  return {
    granularity: timeframe.granularity,
    label: timeframe.label,
    role: timeframe.role,
    candles: confirmed,
    chartCandles: [...candles].sort((a, b) => a.epoch - b.epoch),
    signals,
    latestSignal: signals[signals.length - 1] ?? null,
    currentSma: latest?.mean ?? null,
    stdDev: hasBands ? latest.deviation : null,
    lastClose: confirmed[lastIndex]?.close ?? null,
    bbHigh: hasBands ? latest.mean! + BB_DEVIATION * latest.deviation! : null,
    bbLow: hasBands ? latest.mean! - BB_DEVIATION * latest.deviation! : null,
    updatedEpoch: confirmed[lastIndex]?.epoch ?? null,
  };
}

export type LiveCrossEvaluation = {
  gap: number | null;
  baselineGap: number | null;
  baselinePrice: number | null;
  signal: Signal | null;
};

/** Detect an SMA360 price cross from the forming candle, without waiting for close. */
export function evaluateLiveCrossover(
  timeframe: Timeframe,
  candles: Candle[],
  nowEpoch: number,
  previousGap?: number,
  previousPrice?: number,
): LiveCrossEvaluation {
  const ordered = [...candles].sort((a, b) => a.epoch - b.epoch);
  const confirmed = ordered.filter((candle) => candle.epoch + timeframe.granularity <= nowEpoch);
  const forming = ordered[ordered.length - 1];
  if (!forming || forming.epoch + timeframe.granularity <= nowEpoch || confirmed.length < SMA_PERIOD) {
    return { gap: null, baselineGap: null, baselinePrice: null, signal: null };
  }

  const baseWindow = confirmed.slice(-SMA_PERIOD);
  const baseCloses = baseWindow.map((candle) => candle.close);
  const baselineMean = baseCloses.reduce((sum, value) => sum + value, 0) / SMA_PERIOD;
  const baselineVariance = baseCloses.reduce((sum, value) => sum + (value - baselineMean) ** 2, 0) / SMA_PERIOD;
  const baselineDeviation = Math.sqrt(baselineVariance);
  const baselinePrice = baseWindow[baseWindow.length - 1].close;
  const baselineGap = baselinePrice - baselineMean;

  const liveCloses = [...baseCloses.slice(1), forming.close];
  const liveMean = liveCloses.reduce((sum, value) => sum + value, 0) / SMA_PERIOD;
  const liveVariance = liveCloses.reduce((sum, value) => sum + (value - liveMean) ** 2, 0) / SMA_PERIOD;
  const liveDeviation = Math.sqrt(liveVariance);
  const gap = forming.close - liveMean;
  const fromGap = previousGap ?? baselineGap;
  const fromPrice = previousPrice ?? baselinePrice;

  const direction: Direction | null = fromGap <= 0 && gap > 0
    ? 'BUY'
    : fromGap >= 0 && gap < 0
      ? 'SELL'
      : null;
  if (!direction || baselineDeviation <= 0 || liveDeviation <= 0) {
    return { gap, baselineGap, baselinePrice, signal: null };
  }

  const denominator = fromGap - gap;
  if (denominator === 0) return { gap, baselineGap, baselinePrice, signal: null };
  const fraction = Math.max(0, Math.min(1, fromGap / denominator));
  const entry = fromPrice + (forming.close - fromPrice) * fraction;
  const meanAtCross = baselineMean + (liveMean - baselineMean) * fraction;
  const deviationAtCross = baselineDeviation + (liveDeviation - baselineDeviation) * fraction;
  const levels = buildLevels(direction, meanAtCross, deviationAtCross, entry);
  if (!levels) return { gap, baselineGap, baselinePrice, signal: null };

  return {
    gap,
    baselineGap,
    baselinePrice,
    signal: { direction, signalEpoch: nowEpoch, levels, outcome: { tp1Epoch: null, tp2Epoch: null, tp3Epoch: null, slEpoch: null, status: 'Open', closed: false }, live: true },
  };
}

export function mergeCandle(candles: Candle[], incoming: Candle): Candle[] {
  const index = candles.findIndex((candle) => candle.epoch === incoming.epoch);
  if (index === -1) {
    const next = [...candles, incoming].sort((a, b) => a.epoch - b.epoch);
    if (next.length > CHART_HISTORY_CANDLES + 60) {
      next.splice(0, next.length - (CHART_HISTORY_CANDLES + 60));
    }
    return next;
  }
  const next = [...candles];
  next[index] = incoming;
  return next;
}

export function formatPrice(price: number | null, digits = 4): string {
  if (price == null) return '—';
  return price.toFixed(digits);
}

export function formatDateTime(epoch: number | null): string {
  if (!epoch) return '—';
  return formatLocalDateTime(epoch * 1000);
}