import type { Candle } from '@/lib/deriv';
import { STRATEGY_PERIOD, type Timeframe } from '@/lib/sma';
import { buildLevels, type Direction, type Signal, type SignalLevels, type SignalOutcome } from '@/lib/signals';

export type BacktestSignalCandidate = {
  signal: Signal;
  /** Candle close time: the signal must remain hidden until this replay time. */
  confirmedAt: number;
  /** Index in the original sorted history; used to evaluate only revealed candles. */
  outcomeStartIndex: number;
};

const OPEN_OUTCOME: SignalOutcome = {
  tp1Epoch: null,
  tp2Epoch: null,
  tp3Epoch: null,
  slEpoch: null,
  status: 'Open',
  closed: false,
};

function evaluateOrderedOutcome(
  direction: Direction,
  levels: SignalLevels,
  candles: Candle[],
  startIndex: number,
): SignalOutcome {
  let tp1Epoch: number | null = null;
  let tp2Epoch: number | null = null;
  let tp3Epoch: number | null = null;
  let slEpoch: number | null = null;

  for (let index = startIndex; index < candles.length; index += 1) {
    const candle = candles[index];
    const stopTouched = direction === 'BUY'
      ? candle.low <= levels.stopLoss
      : candle.high >= levels.stopLoss;
    const target1Touched = tp1Epoch === null && (direction === 'BUY'
      ? candle.high >= levels.tp1
      : candle.low <= levels.tp1);
    const target2Touched = tp2Epoch === null && (direction === 'BUY'
      ? candle.high >= levels.tp2
      : candle.low <= levels.tp2);
    const target3Touched = tp3Epoch === null && (direction === 'BUY'
      ? candle.high >= levels.tp3
      : candle.low <= levels.tp3);

    // If SL and a target occur in one OHLC candle, preserve conservative
    // stop-first handling because their intrabar order is unknowable.
    if (stopTouched) {
      slEpoch = candle.epoch;
      break;
    }
    if (target1Touched) tp1Epoch = candle.epoch;
    if (target2Touched) tp2Epoch = candle.epoch;
    if (target3Touched) {
      tp3Epoch = candle.epoch;
      break;
    }
  }

  const status = tp3Epoch !== null ? 'TP3'
    : slEpoch !== null ? 'Stopped'
      : tp2Epoch !== null ? 'TP2'
        : tp1Epoch !== null ? 'TP1'
          : 'Open';
  return {
    tp1Epoch,
    tp2Epoch,
    tp3Epoch,
    slEpoch,
    status,
    closed: tp3Epoch !== null || slEpoch !== null,
  };
}

/**
 * Precompute the SMA360 crossover candidates once when a history snapshot is
 * loaded. Replay steps only reveal candidates whose confirmation candle has
 * closed; no later candle is consulted during candidate generation.
 */
export function computeBacktestSignalCandidates(
  timeframe: Timeframe,
  candles: Candle[],
): BacktestSignalCandidate[] {
  const ordered = [...candles].sort((a, b) => a.epoch - b.epoch);
  if (ordered.length <= STRATEGY_PERIOD) return [];

  const closes = ordered.map((candle) => candle.close);
  const origin = closes[0];
  const shifted = closes.map((value) => value - origin);
  const stats: Array<{ mean: number; deviation: number } | null> =
    Array.from({ length: closes.length }, () => null);

  let sum = 0;
  let sumSquares = 0;
  for (let index = 0; index < STRATEGY_PERIOD; index += 1) {
    const value = shifted[index];
    sum += value;
    sumSquares += value * value;
  }

  const recordStats = (index: number) => {
    const shiftedMean = sum / STRATEGY_PERIOD;
    const variance = Math.max(0, sumSquares / STRATEGY_PERIOD - shiftedMean * shiftedMean);
    stats[index] = {
      mean: origin + shiftedMean,
      deviation: Math.sqrt(variance),
    };
  };

  recordStats(STRATEGY_PERIOD - 1);
  for (let index = STRATEGY_PERIOD; index < closes.length; index += 1) {
    const removed = shifted[index - STRATEGY_PERIOD];
    const added = shifted[index];
    sum += added - removed;
    sumSquares += added * added - removed * removed;
    recordStats(index);
  }

  const candidates: BacktestSignalCandidate[] = [];
  for (let index = STRATEGY_PERIOD; index < ordered.length; index += 1) {
    const previous = stats[index - 1];
    const current = stats[index];
    if (!previous || !current) continue;

    const previousGap = ordered[index - 1].close - previous.mean;
    const currentGap = ordered[index].close - current.mean;
    const direction: Direction | null = previousGap <= 0 && currentGap > 0
      ? 'BUY'
      : previousGap >= 0 && currentGap < 0
        ? 'SELL'
        : null;
    if (!direction) continue;

    const denominator = previousGap - currentGap;
    if (denominator === 0) continue;
    const fraction = Math.max(0, Math.min(1, previousGap / denominator));
    const entry = ordered[index - 1].close
      + (ordered[index].close - ordered[index - 1].close) * fraction;
    const meanAtCross = previous.mean + (current.mean - previous.mean) * fraction;
    const deviationAtCross = previous.deviation
      + (current.deviation - previous.deviation) * fraction;
    const levels = buildLevels(direction, meanAtCross, deviationAtCross, entry);
    if (!levels) continue;

    candidates.push({
      signal: {
        direction,
        signalEpoch: Math.floor(
          ordered[index - 1].epoch
            + timeframe.granularity
            + timeframe.granularity * fraction,
        ),
        levels,
        outcome: OPEN_OUTCOME,
      },
      confirmedAt: ordered[index].epoch + timeframe.granularity,
      outcomeStartIndex: index + 1,
    });
  }
  return candidates;
}

/**
 * Reveal signals only after their confirmation candle closes. Outcomes are
 * updated for the eight rows currently rendered; older rows retain their
 * signal details without repeatedly rescanning years of subsequent candles.
 */
export function evaluateBacktestSignalsAtCursor(
  candidates: BacktestSignalCandidate[],
  visibleCandles: Candle[],
  replayEpoch: number,
): Signal[] {
  const revealed = candidates.filter((candidate) => candidate.confirmedAt <= replayEpoch);
  const firstDetailed = Math.max(0, revealed.length - 8);
  return revealed.map((candidate, index) => {
    if (index < firstDetailed) return candidate.signal;
    return {
      ...candidate.signal,
      outcome: evaluateOrderedOutcome(
        candidate.signal.direction,
        candidate.signal.levels,
        visibleCandles,
        candidate.outcomeStartIndex,
      ),
    };
  });
}
