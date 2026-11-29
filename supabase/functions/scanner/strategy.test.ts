import { computeSignals } from "./strategy.ts";
import type { Candle } from "./deriv.ts";

const GRANULARITY = 1800;
const START = 1_700_000_000;

function candle(index: number, close: number): Candle {
  return { epoch: START + index * GRANULARITY, open: close, high: close, low: close, close };
}

Deno.test("scanner returns the most recent actual confirmed SMA20 cross", () => {
  const candles: Candle[] = Array.from({ length: 20 }, (_, index) =>
    candle(index, index % 2 === 0 ? 101 : 99));
  candles.push(candle(20, 110), candle(21, 90));
  // This extreme candle is still forming and must not create a signal.
  candles.push(candle(22, 1000));

  const nowEpoch = START + 22 * GRANULARITY + GRANULARITY - 1;
  const result = computeSignals([...candles].reverse(), GRANULARITY, nowEpoch);

  if (result.signals.length !== 2) {
    throw new Error(`Expected BUY and SELL crosses, received ${result.signals.length}`);
  }
  if (result.signals[0].direction !== "BUY" || result.signals[1].direction !== "SELL") {
    throw new Error("Expected the latest two crosses to be BUY then SELL");
  }
  if (result.signals[1].signalEpoch <= result.signals[0].signalEpoch) {
    throw new Error("Signals must be ordered chronologically");
  }
  if (result.signals[1].signalEpoch < START + 20 * GRANULARITY ||
      result.signals[1].signalEpoch > START + 21 * GRANULARITY) {
    throw new Error("SELL timestamp must be interpolated inside the actual cross candle pair");
  }
  if (result.lastConfirmedEpoch !== START + 21 * GRANULARITY) {
    throw new Error("An unclosed candle must not advance the confirmed-candle marker");
  }
});

Deno.test("scanner does not invent a cross when history starts inside an existing trend", () => {
  const candles: Candle[] = Array.from({ length: 20 }, (_, index) =>
    candle(index, index % 2 === 0 ? 101 : 103));
  candles.push(candle(20, 104), candle(21, 104));
  const result = computeSignals(candles, GRANULARITY, START + 22 * GRANULARITY);
  if (result.signals.length !== 0) {
    throw new Error("A pre-existing above-SMA regime is not a new crossover");
  }
});
