import { computeSignals } from "./strategy.ts";
import type { Candle } from "./deriv.ts";

function assert(condition: boolean, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function candlesFrom(closes: number[], granularity = 60): Candle[] {
  return closes.map((close, index) => ({
    epoch: index * granularity,
    open: close,
    high: close + 0.5,
    low: close - 0.5,
    close,
  }));
}

Deno.test("does not invent a crossover when the fetched history starts inside a trend", () => {
  const closes = Array.from({ length: 40 }, (_, index) => 100 + index);
  const result = computeSignals(candlesFrom(closes), 60, 10_000);
  assert(result.signals.length === 0, "a continuing BUY regime is not a new crossover");
});

Deno.test("returns the most recent confirmed BUY/SELL cross from candle history", () => {
  const closes = Array.from({ length: 20 }, (_, index) => index % 2 === 0 ? 99 : 101);
  closes.push(97, 103);
  const result = computeSignals(candlesFrom(closes), 60, 10_000);

  assert(result.signals.length === 2, "both confirmed direction changes should be retained");
  assert(result.signals[0].direction === "SELL", "first transition should be SELL");
  assert(result.signals[1].direction === "BUY", "latest transition should be BUY");
  assert(Number.isInteger(result.signals[1].signalEpoch), "signal timestamp must be whole seconds for bigint storage");
  assert(result.signals[1].signalEpoch >= 20 * 60 && result.signals[1].signalEpoch < 21 * 60, "latest cross timestamp must remain inside the actual crossover interval");
  assert(Math.abs(result.signals[1].levels.entry - result.signals[1].levels.mean) < 1e-9, "entry must remain at the interpolated price/SMA intersection");
});

Deno.test("ignores a forming candle when selecting the latest crossover", () => {
  const closes = Array.from({ length: 20 }, (_, index) => index % 2 === 0 ? 99 : 101);
  closes.push(97, 103, 50);
  const result = computeSignals(candlesFrom(closes), 60, 22 * 60);

  assert(result.signals.length === 2, "the unclosed final candle must not create another signal");
  assert(result.signals[result.signals.length - 1].direction === "BUY", "latest confirmed cross remains BUY");
});
