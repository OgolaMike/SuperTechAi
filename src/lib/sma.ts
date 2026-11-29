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

export const TIMEFRAMES: Timeframe[] = [
  { granularity: 60, label: 'M1', role: 'Entry timing · confirmation only', candleCount: CHART_HISTORY_CANDLES },
  { granularity: 300, label: 'M5', role: 'Entry refinement · confirmation only', candleCount: CHART_HISTORY_CANDLES },
  { granularity: 900, label: 'M15', role: 'Minimum execution timeframe', candleCount: CHART_HISTORY_CANDLES },
  { granularity: 1800, label: 'M30', role: 'Primary entry and market structure', candleCount: CHART_HISTORY_CANDLES },
  { granularity: 3600, label: 'H1', role: 'Short-term confirmation', candleCount: CHART_HISTORY_CANDLES },
  { granularity: 7200, label: 'H2', role: 'Short-term structure', candleCount: CHART_HISTORY_CANDLES },
  { granularity: 10800, label: 'H3', role: 'Intermediate structure', candleCount: CHART_HISTORY_CANDLES },
  { granularity: 14400, label: 'H4', role: 'Higher-timeframe confirmation', candleCount: CHART_HISTORY_CANDLES },
  { granularity: 21600, label: 'H6', role: 'Higher-timeframe confirmation', candleCount: CHART_HISTORY_CANDLES },
  { granularity: 28800, label: 'H8', role: 'Higher-timeframe trend', candleCount: CHART_HISTORY_CANDLES },
  { granularity: 43200, label: 'H12', role: 'Major market context', candleCount: CHART_HISTORY_CANDLES },
  { granularity: 86400, label: 'D1', role: 'Daily market context', candleCount: CHART_HISTORY_CANDLES },
  { granularity: 604800, label: 'W1', role: 'Highest timeframe · weekly bias', candleCount: CHART_HISTORY_CANDLES },
];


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

const SMA_PERIOD = 20;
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

// Signal only on an actual confirmed close crossing of the 20-period SMA.
// BUY: previous close was at/below its SMA20 and current close is above.
// SELL: previous close was at/above its SMA20 and current close is below.
// The entry is interpolated at the price/SMA intersection between those two closes.
// The still-forming candle is excluded from signal generation.
export function computeTfState(timeframe: Timeframe, candles: Candle[], nowEpoch: number): TfState {
  const confirmed = [...candles]
    .sort((a, b) => a.epoch - b.epoch)
    .filter((candle) => candle.epoch + timeframe.granularity <= nowEpoch);
  const stats = rollingStats(confirmed.map((candle) => candle.close), SMA_PERIOD);
  const signals: Signal[] = [];

  for (let i = SMA_PERIOD; i < confirmed.length; i += 1) {
    const previous = stats[i - 1];
    const current = stats[i];
    if (previous.mean == null || current.mean == null ||
        previous.deviation == null || current.deviation == null) continue;

    const previousClose = confirmed[i - 1].close;
    const currentClose = confirmed[i].close;
    const previousGap = previousClose - previous.mean;
    const currentGap = currentClose - current.mean;

    const direction: Direction | null =
      previousGap <= 0 && currentGap > 0 ? 'BUY'
      : previousGap >= 0 && currentGap < 0 ? 'SELL'
      : null;
    if (!direction) continue;

    // Linear interpolation estimates the crossing price between the prior
    // and current confirmed candle closes; it avoids a delayed next-candle entry.
    const denominator = previousGap - currentGap;
    const crossRatio = denominator === 0 ? 1 : Math.max(0, Math.min(1, previousGap / denominator));
    const crossEntry = previousClose + (currentClose - previousClose) * crossRatio;
    const levels = buildLevels(direction, current.mean, current.deviation, crossEntry);
    if (!levels) continue;

    signals.push({
      direction,
      signalEpoch: confirmed[i].epoch,
      levels,
      outcome: evaluateOutcome(direction, levels, confirmed.slice(i + 1)),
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