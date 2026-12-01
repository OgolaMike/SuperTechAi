import type { Candle } from './deriv';

export type LatestPriceActionZone = {
  epoch: number;
  low: number;
  high: number;
  kind: 'SUPPORT' | 'RESISTANCE';
};

/**
 * Finds the newest confirmed swing level in the available candle history.
 * The live, still-forming candle is excluded. Two candles on each side must
 * confirm a pivot; the rectangle width is based on recent average candle range.
 * This is display-only context and does not generate or alter trade signals.
 */
export function getLatestPriceActionZone(
  candles: Candle[],
  granularity: number,
): LatestPriceActionZone | null {
  const now = Math.floor(Date.now() / 1000);
  const closed = candles.filter((candle) => candle.epoch + granularity <= now);
  if (closed.length < 5) return null;

  const recent = closed.slice(-20);
  const averageRange = recent.reduce((sum, candle) => sum + Math.max(0, candle.high - candle.low), 0) / recent.length;
  const latestClose = closed[closed.length - 1].close;
  const halfWidth = Math.max(averageRange * 0.18, Math.abs(latestClose) * 0.00015);
  let newest: { index: number; kind: 'SUPPORT' | 'RESISTANCE'; price: number } | null = null;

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

    if (isResistance && (!newest || index > newest.index)) {
      newest = { index, kind: 'RESISTANCE', price: candle.high };
    }
    if (isSupport && (!newest || index > newest.index)) {
      newest = { index, kind: 'SUPPORT', price: candle.low };
    }
  }

  if (!newest || !Number.isFinite(newest.price) || halfWidth <= 0) return null;
  return {
    epoch: closed[newest.index].epoch,
    low: newest.price - halfWidth,
    high: newest.price + halfWidth,
    kind: newest.kind,
  };
}
