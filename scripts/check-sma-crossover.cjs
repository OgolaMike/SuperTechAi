const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

require.extensions['.ts'] = (module, filename) => {
  const source = fs.readFileSync(filename, 'utf8');
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
    fileName: filename,
  }).outputText;
  module._compile(output, filename);
};

const { computeTfState, TIMEFRAMES } = require('../src/lib/sma.ts');
const { buildLevels, evaluateOutcome } = require('../src/lib/signals.ts');
const timeframe = TIMEFRAMES.find((item) => item.label === 'M15');
assert.ok(timeframe, 'M15 timeframe must exist');

function candlesFrom(closes, granularity = timeframe.granularity) {
  const now = Math.floor(Date.now() / 1000);
  const latestOpen = Math.floor(now / granularity) * granularity - granularity;
  return closes.map((close, index) => ({
    epoch: latestOpen - (closes.length - 1 - index) * granularity,
    open: close,
    high: close + 0.2,
    low: close - 0.2,
    close,
    symbol: 'TESTUSDT',
  }));
}

const buyCloses = [...Array(20).fill(100), 99, 102];
const buyState = computeTfState(timeframe, candlesFrom(buyCloses), Math.floor(Date.now() / 1000));
assert.equal(buyState.signals.length, 1, 'one real below-to-above SMA20 cross should create one signal');
assert.equal(buyState.latestSignal.direction, 'BUY');
assert.ok(buyState.latestSignal.levels.entry > 99 && buyState.latestSignal.levels.entry < 102,
  'BUY entry must be interpolated between the two crossover closes');
assert.ok(Math.abs(buyState.latestSignal.levels.entry - 100.05) < 0.2,
  'BUY entry should be close to the SMA intersection, not the later candle close');

const sellCloses = [...Array(20).fill(100), 101, 98];
const sellState = computeTfState(timeframe, candlesFrom(sellCloses), Math.floor(Date.now() / 1000));
assert.equal(sellState.signals.length, 1, 'one real above-to-below SMA20 cross should create one signal');

assert.equal(sellState.latestSignal.direction, 'SELL');

const reversalState = computeTfState(timeframe, candlesFrom([...Array(20).fill(100), 99, 102, 98]), Math.floor(Date.now() / 1000));
assert.deepEqual(reversalState.signals.map((signal) => signal.direction), ['BUY', 'SELL'],
  'every genuine reversal cross must be recorded in chronological order');
assert.equal(reversalState.latestSignal.direction, 'SELL', 'the latest signal must be the most recent actual cross');

const buyLevels = buildLevels('BUY', 100, 2, 100);
assert.ok(buyLevels);
assert.equal(buyLevels.stopLoss, 99, 'BUY stop must remain 0.5 standard deviations below SMA20');
assert.equal(buyLevels.tp1, 103, 'TP1 must remain 1.5 standard deviations above SMA20');
assert.equal(buyLevels.tp2, 105, 'TP2 must remain 2.5 standard deviations above SMA20');
assert.equal(buyLevels.tp3, 106, 'TP3 must remain 3 standard deviations above SMA20');
const sellLevels = buildLevels('SELL', 100, 2, 100);
assert.ok(sellLevels);
assert.equal(sellLevels.stopLoss, 101);
assert.equal(sellLevels.tp1, 97);
assert.equal(sellLevels.tp2, 95);
assert.equal(sellLevels.tp3, 94);

const noCross = computeTfState(timeframe, candlesFrom([...Array(30).fill(101)]), Math.floor(Date.now() / 1000));
assert.equal(noCross.signals.length, 0, 'a history that starts above SMA20 must not invent a new cross');

const partialCandles = candlesFrom([...Array(20).fill(100), 99, 102]);
partialCandles[partialCandles.length - 1].epoch = Math.floor(Date.now() / 1000);
const partialState = computeTfState(timeframe, partialCandles, Math.floor(Date.now() / 1000));
assert.equal(partialState.signals.length, 0, 'an unclosed candle must not trigger a signal');

const levels = { mean: 100, deviation: 1, entry: 100, stopLoss: 99, tp1: 101, tp2: 102, tp3: 103 };
const targetHit = evaluateOutcome('BUY', levels, [{ epoch: 1, open: 100, high: 101.2, low: 100.2, close: 100.8 }]);
assert.equal(targetHit.tp1Epoch, 1, 'intrabar high must count as a BUY target touch');
assert.equal(targetHit.status, 'TP1');
const ambiguous = evaluateOutcome('BUY', levels, [{ epoch: 2, open: 100, high: 101.2, low: 98.8, close: 100.5 }]);
assert.equal(ambiguous.slEpoch, 2, 'stop must be evaluated conservatively before targets when both are touched');
assert.equal(ambiguous.status, 'Stopped');

const smaSource = fs.readFileSync(path.join(__dirname, '../src/lib/sma.ts'), 'utf8');
assert.match(smaSource, /const SMA_PERIOD = 20;/, 'the signal engine must use SMA20');
console.log('PASS: SMA20 BUY/SELL cross, interpolated entry, incomplete-candle exclusion, no invented initial trend signal, and conservative OHLC target/stop calculations.');
