import type { Candle } from '@/lib/deriv';
import { STRATEGY_PERIOD, type Timeframe } from '@/lib/sma';
import { buildLevels, type Direction, type Signal, type SignalLevels, type SignalOutcome } from '@/lib/signals';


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
 * Replay-only signal analysis.
 *
 * The live dashboard keeps its established computeTfState implementation.
 * Historical replay can reveal hundreds of thousands of candles, so this
 * equivalent SMA360 crossover pass uses rolling sums instead of rebuilding
 * and reducing 360-value arrays for every candle. Outcomes are evaluated only
 * against candles already revealed by the replay cursor.
 */
export function computeBacktestSignals(
  timeframe: Timeframe,
  candles: Candle[],
  nowEpoch: number,
): Signal[] {
  const ordered = [...candles].sort((a, b) => a.epoch - b.epoch);
  const confirmed = ordered.filter(
    (candle) => candle.epoch + timeframe.granularity <= nowEpoch,
  );
  if (confirmed.length <= STRATEGY_PERIOD) return [];

  const closes = confirmed.map((candle) => candle.close);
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
    // Shifting by the first close keeps the variance calculation well-scaled
    // for markets whose absolute price is much larger than candle movement.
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

  const signals: Signal[] = [];
  for (let index = STRATEGY_PERIOD; index < confirmed.length; index += 1) {
    const previous = stats[index - 1];
    const current = stats[index];
    if (!previous || !current) continue;

    const previousGap = confirmed[index - 1].close - previous.mean;
    const currentGap = confirmed[index].close - current.mean;
    const direction: Direction | null = previousGap <= 0 && currentGap > 0
      ? 'BUY'
      : previousGap >= 0 && currentGap < 0
        ? 'SELL'
        : null;
    if (!direction) continue;

    const denominator = previousGap - currentGap;
    if (denominator === 0) continue;
    const fraction = Math.max(0, Math.min(1, previousGap / denominator));
    const entry = confirmed[index - 1].close
      + (confirmed[index].close - confirmed[index - 1].close) * fraction;
    const meanAtCross = previous.mean + (current.mean - previous.mean) * fraction;
    const deviationAtCross = previous.deviation
      + (current.deviation - previous.deviation) * fraction;
    const levels = buildLevels(direction, meanAtCross, deviationAtCross, entry);
    if (!levels) continue;

    signals.push({
      direction,
      signalEpoch: Math.floor(
        confirmed[index - 1].epoch
          + timeframe.granularity
          + timeframe.granularity * fraction,
      ),
      levels,
      // confirmed is an ordered prefix of ordered; slice avoids a full-array
      // filter and sort for every signal while preserving the no-future rule.
      outcome: evaluateOrderedOutcome(direction, levels, ordered, index + 1),
    });
  }

  return signals;
}
