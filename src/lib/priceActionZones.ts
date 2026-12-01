import type { Candle } from './deriv';

export type PriceActionLevel = {
  epoch: number;
  price: number;
  low: number;
  high: number;
};

export type LatestSupportResistance = {
  support: PriceActionLevel | null;
  resistance: PriceActionLevel | null;
};

/**
 * Finds the most recently confirmed support AND resistance independently.
 * A level is a confirmed two-candle swing pivot, using closed candles only.
 * The pivot epoch records when the price level formed; chart rectangles are
 * drawn across the chart at the level's price, not at the pivot's x-position.
 * Display-only: it never changes signal, entry, stop, or target calculations.
 */
export function getLatestSupportResistance(
  candles: Candle[],
  granularity: number,
): LatestSupportResistance {
  const now = Math.floor(Date.now() / 1000);
  const closed = candles.filter((candle) => candle.epoch + granularity <= now);
  if (closed.length < 5) return { support: null, resistance: null };

  const recent = closed.slice(-20);
  const averageRange = recent.reduce(
    (sum, candle) => sum + Math.max(0, candle.high - candle.low), 0,
  ) / recent.length;
  const latestClose = closed[closed.length - 1].close;
  const halfWidth = Math.max(averageRange * 0.18, Math.abs(latestClose) * 0.00015);
  if (!Number.isFinite(halfWidth) || halfWidth <= 0) return { support: null, resistance: null };

  let support: PriceActionLevel | null = null;
  let resistance: PriceActionLevel | null = null;

  for (let index = 2; index < closed.length - 2; index += 1) {
    const candle = closed[index];
    const isResistance = closed[index - 2].high <= candle.high
      && closed[index - 1].high <= candle.high
      && closed[index + 1].high < candle.high
      && closed[index + 2].high < candle.high;
    const isSupport = closed[index - 2].low >= candle.low
      && closed[index - 1].low >= candle.low
      && closed[index + 1].low > candle.low
      && closed[index + 2].low > candle.low;

    if (isSupport) {
      support = {
        epoch: candle.epoch,
        price: candle.low,
        low: candle.low - halfWidth,
        high: candle.low + halfWidth,
      };
    }
    if (isResistance) {
      resistance = {
        epoch: candle.epoch,
        price: candle.high,
        low: candle.high - halfWidth,
        high: candle.high + halfWidth,
      };
    }
  }

  return { support, resistance };
}
