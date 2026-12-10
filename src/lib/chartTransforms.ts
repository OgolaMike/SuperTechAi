import type { Candle } from '@/lib/deriv';
import type { ChartStyle } from '@/components/ChartStylePicker';

function median(values: number[]) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function typicalBoxSize(candles: Candle[]) {
  const recent = candles.slice(-20);
  const ranges = recent.map(candle => Math.max(candle.high - candle.low, Math.abs(candle.close - candle.open)));
  const positive = ranges.filter(value => Number.isFinite(value) && value > 0);
  return Math.max(median(positive) * 0.5, 0.00000001);
}

function heikinAshi(candles: Candle[]): Candle[] {
  let previousOpen = 0;
  let previousClose = 0;
  return candles.map((candle, index) => {
    const close = (candle.open + candle.high + candle.low + candle.close) / 4;
    const open = index === 0 ? (candle.open + candle.close) / 2 : (previousOpen + previousClose) / 2;
    const next = { ...candle, open, close, high: Math.max(candle.high, open, close), low: Math.min(candle.low, open, close) };
    previousOpen = open;
    previousClose = close;
    return next;
  });
}

// Close-based transformations preserve the source timestamps and point count so
// overlays remain aligned. These are chart views only; source OHLC and signals are untouched.
function renko(candles: Candle[]): Candle[] {
  if (!candles.length) return candles;
  const box = typicalBoxSize(candles);
  let brickClose = candles[0].open;
  let direction = 0;
  return candles.map(candle => {
    const move = candle.close - brickClose;
    const boxes = Math.floor(Math.abs(move) / box);
    if (boxes > 0) {
      const nextDirection = move > 0 ? 1 : -1;
      if (direction === 0 || direction === nextDirection || boxes >= 2) {
        const reversalBoxes = direction !== 0 && direction !== nextDirection ? Math.max(2, boxes) : boxes;
        const open = brickClose;
        brickClose += nextDirection * reversalBoxes * box;
        direction = nextDirection;
        return { ...candle, open, close: brickClose, high: Math.max(open, brickClose), low: Math.min(open, brickClose) };
      }
    }
    return { ...candle, open: brickClose, close: brickClose, high: brickClose, low: brickClose };
  });
}

function lineBreak(candles: Candle[]): Candle[] {
  const result: Candle[] = [];
  const closes: number[] = [];
  let last = candles[0]?.close ?? 0;
  for (const candle of candles) {
    const recent = closes.slice(-3);
    const highest = recent.length ? Math.max(...recent) : last;
    const lowest = recent.length ? Math.min(...recent) : last;
    let next = last;
    if (!recent.length || candle.close > highest || candle.close < lowest) next = candle.close;
    closes.push(next);
    result.push({ ...candle, open: last, close: next, high: Math.max(last, next), low: Math.min(last, next) });
    last = next;
  }
  return result;
}

function kagi(candles: Candle[]): Candle[] {
  if (!candles.length) return candles;
  const reversal = typicalBoxSize(candles) * 2;
  let pivot = candles[0].close;
  let direction = 0;
  return candles.map(candle => {
    const delta = candle.close - pivot;
    if (direction === 0 && Math.abs(delta) >= reversal) direction = delta > 0 ? 1 : -1;
    if (direction !== 0 && delta * direction < -reversal) direction *= -1;
    if (direction === 0) return { ...candle, open: pivot, high: pivot, low: pivot, close: pivot };
    const next = direction > 0 ? Math.max(pivot, candle.close) : Math.min(pivot, candle.close);
    const result = { ...candle, open: pivot, close: next, high: Math.max(pivot, next), low: Math.min(pivot, next) };
    pivot = next;
    return result;
  });
}

function pointFigure(candles: Candle[]): Candle[] {
  if (!candles.length) return candles;
  const box = typicalBoxSize(candles);
  const reversal = box * 3;
  let columnClose = candles[0].close;
  let direction = 0;
  return candles.map(candle => {
    const move = candle.close - columnClose;
    const nextDirection = Math.abs(move) >= reversal ? (move > 0 ? 1 : -1) : Math.abs(move) >= box && (direction === 0 || move * direction > 0) ? (move > 0 ? 1 : -1) : direction;
    if (nextDirection !== 0 && (direction === 0 || (nextDirection === direction && move * direction > 0) || Math.abs(move) >= reversal)) {
      const open = columnClose;
      const boxes = Math.max(1, Math.floor(Math.abs(move) / box));
      columnClose += nextDirection * boxes * box;
      direction = nextDirection;
      return { ...candle, open, close: columnClose, high: Math.max(open, columnClose), low: Math.min(open, columnClose) };
    }
    return { ...candle, open: columnClose, close: columnClose, high: columnClose, low: columnClose };
  });
}

export function transformChartCandles(candles: Candle[], style: ChartStyle): Candle[] {
  switch (style) {
    case 'heikin-ashi': return heikinAshi(candles);
    case 'renko': return renko(candles);
    case 'line-break': return lineBreak(candles);
    case 'kagi': return kagi(candles);
    case 'point-figure': return pointFigure(candles);
    default: return candles;
  }
}
