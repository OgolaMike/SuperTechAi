import type { Candle, MarketTick } from './deriv';

export const SECOND_TIMEFRAME_GRANULARITIES = [10, 15, 30] as const;

export type SecondCandleUpdate = {
  granularity: number;
  candle: Candle;
};

/** Build OHLC bars from timestamped trades/ticks using exchange event time. */
export function aggregateTicksToCandles(ticks: MarketTick[], granularity: number): Candle[] {
  if (!Number.isInteger(granularity) || granularity <= 0) return [];
  const buckets = new Map<number, Candle>();
  const orderedTicks = [...ticks].sort((a, b) => a.epoch - b.epoch);
  for (const tick of orderedTicks) {
    if (!tick.symbol || !Number.isFinite(tick.epoch) || !Number.isFinite(tick.price)) continue;
    const epoch = Math.floor(tick.epoch / granularity) * granularity;
    const previous = buckets.get(epoch);
    buckets.set(epoch, previous
      ? {
          ...previous,
          high: Math.max(previous.high, tick.price),
          low: Math.min(previous.low, tick.price),
          close: tick.price,
        }
      : {
          epoch,
          open: tick.price,
          high: tick.price,
          low: tick.price,
          close: tick.price,
          symbol: tick.symbol,
        });
  }
  return [...buckets.values()].sort((a, b) => a.epoch - b.epoch);
}

/** Maintains the current 10s/15s/30s candle for each live symbol. */
export class SecondsCandleAggregator {
  private current = new Map<string, Candle>();

  seed(symbol: string, granularity: number, candle: Candle): void {
    this.current.set(`${symbol}:${granularity}`, candle);
  }

  ingest(tick: MarketTick): SecondCandleUpdate[] {
    if (!tick.symbol || !Number.isFinite(tick.epoch) || !Number.isFinite(tick.price)) return [];
    return SECOND_TIMEFRAME_GRANULARITIES.map((granularity) => {
      const epoch = Math.floor(tick.epoch / granularity) * granularity;
      const key = `${tick.symbol}:${granularity}`;
      const previous = this.current.get(key);
      const candle: Candle = previous?.epoch === epoch
        ? {
            ...previous,
            high: Math.max(previous.high, tick.price),
            low: Math.min(previous.low, tick.price),
            close: tick.price,
          }
        : {
            epoch,
            open: tick.price,
            high: tick.price,
            low: tick.price,
            close: tick.price,
            symbol: tick.symbol,
          };
      this.current.set(key, candle);
      return { granularity, candle };
    });
  }
}
