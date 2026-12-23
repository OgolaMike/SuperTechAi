import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, StepForward, Upload } from 'lucide-react';
import { DerivClient, type Candle } from '@/lib/deriv';
import { computeTfState, type Asset, type Timeframe } from '@/lib/sma';
import type { Signal } from '@/lib/signals';

const HISTORICAL_TIMEFRAMES: Timeframe[] = [
  { granularity: 60, label: 'M1', role: '1-minute candles', candleCount: 5000 },
  { granularity: 300, label: 'M5', role: '5-minute candles', candleCount: 5000 },
  { granularity: 900, label: 'M15', role: '15-minute candles', candleCount: 5000 },
  { granularity: 1800, label: 'M30', role: '30-minute candles', candleCount: 5000 },
  { granularity: 3600, label: 'H1', role: '1-hour candles', candleCount: 5000 },
  { granularity: 7200, label: 'H2', role: '2-hour candles', candleCount: 5000 },
  { granularity: 14400, label: 'H4', role: '4-hour candles', candleCount: 5000 },
  { granularity: 28800, label: 'H8', role: '8-hour candles', candleCount: 5000 },
  { granularity: 86400, label: 'D1', role: 'Daily candles', candleCount: 5000 },
];

function waitForConnection(client: DerivClient): Promise<void> {
  if (client.getStatus() === 'open') return Promise.resolve();
  return new Promise((resolve, reject) => {
    let unsubscribe: () => void = () => {};
    const timeout = window.setTimeout(() => {
      unsubscribe();
      reject(new Error('Market-data connection timed out. Please try again.'));
    }, 15000);
    unsubscribe = client.onStatus((status, detail) => {
      if (status === 'open') {
        window.clearTimeout(timeout);
        unsubscribe();
        resolve();
      } else if (status === 'error') {
        window.clearTimeout(timeout);
        unsubscribe();
        reject(new Error(detail || 'Unable to connect to market data.'));
      }
    });
  });
}

function formatPrice(value: number, digits: number) {
  return value.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function SignalRow({ signal, digits, onCopy }: { signal: Signal; digits: number; onCopy: () => void }) {
  const buy = signal.direction === 'BUY';
  return <article className="rounded-xl border border-line/15 bg-canvas/35 p-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className={buy ? 'text-xs font-black tracking-wider text-up' : 'text-xs font-black tracking-wider text-down'}>{signal.direction} · {new Date(signal.signalEpoch * 1000).toLocaleString()}</span>
      <span className="rounded-full border border-line/15 px-2 py-1 text-[10px] text-ink-3">{signal.outcome.status}</span>
    </div>
    <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
      <span className="text-ink-3">Entry</span><span className="text-right font-mono text-ink">{formatPrice(signal.levels.entry, digits)}</span>
      <span className="text-ink-3">Stop loss</span><span className="text-right font-mono text-down">{formatPrice(signal.levels.stopLoss, digits)}</span>
      <span className="text-ink-3">TP1 / TP2 / TP3</span><span className="text-right font-mono text-up">{formatPrice(signal.levels.tp1, digits)} / {formatPrice(signal.levels.tp2, digits)} / {formatPrice(signal.levels.tp3, digits)}</span>
    </div>
    <button type="button" onClick={onCopy} className="mt-3 min-h-9 w-full rounded-lg border border-accent/25 bg-accent/[.07] px-3 text-xs font-bold text-accent hover:bg-accent/[.13]">Copy to simulated order</button>
  </article>;
}

export function BacktestWorkspace({ assets }: { assets: Asset[] }) {
  const [symbol, setSymbol] = useState(assets[0]?.symbol ?? 'R_25');
  const [granularity, setGranularity] = useState(900);
  const [loadedCandles, setLoadedCandles] = useState<Candle[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadMessage, setLoadMessage] = useState('');
  const [cursor, setCursor] = useState(19);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [simulated, setSimulated] = useState<Array<{ id: string; direction: string; entry: number; stop: number; target: number; epoch: number }>>([]);
  const clientRef = useRef<DerivClient | null>(null);
  const loadRequestRef = useRef(0);
  const playbackAccumulatorRef = useRef(0);
  const asset = assets.find((item) => item.symbol === symbol);
  const timeframe = HISTORICAL_TIMEFRAMES.find((item) => item.granularity === granularity)!;
  const visibleCandles = useMemo(() => loadedCandles.slice(0, cursor + 1), [loadedCandles, cursor]);
  const replayEpoch = visibleCandles.length ? visibleCandles[visibleCandles.length - 1].epoch + granularity : 0;
  const historicalState = useMemo(
    () => computeTfState(timeframe, visibleCandles, replayEpoch),
    [timeframe, visibleCandles, replayEpoch],
  );
  const signals = historicalState.signals;
  const currentCandle = visibleCandles[visibleCandles.length - 1] ?? null;

  useEffect(() => {
    setSymbol((current) => assets.some((item) => item.symbol === current) ? current : (assets[0]?.symbol ?? current));
  }, [assets]);

  useEffect(() => {
    if (!playing) return;
    // Keep rendering at 20 frames per second while advancing the exact
    // requested average number of historical candles per second.
    playbackAccumulatorRef.current = 0;
    const timer = window.setInterval(() => {
      playbackAccumulatorRef.current += speed / 20;
      const candlesToAdvance = Math.floor(playbackAccumulatorRef.current);
      if (candlesToAdvance < 1) return;
      playbackAccumulatorRef.current -= candlesToAdvance;
      setCursor((current) => Math.min(loadedCandles.length - 1, current + candlesToAdvance));
    }, 50);
    return () => window.clearInterval(timer);
  }, [playing, speed, loadedCandles.length]);

  useEffect(() => () => {
    clientRef.current?.stop();
    clientRef.current = null;
  }, []);

  const loadHistory = useCallback(async () => {
    const requestId = ++loadRequestRef.current;
    setPlaying(false);
    setLoading(true);
    setLoadMessage('');
    setLoadedCandles([]);
    setSimulated([]);
    try {
      const end = Math.floor(Date.now() / 1000);
      const startDate = new Date(end * 1000);
      startDate.setUTCFullYear(startDate.getUTCFullYear() - 1);
      const start = Math.floor(startDate.getTime() / 1000);
      const client = new DerivClient();
      clientRef.current?.stop();
      clientRef.current = client;
      client.start();
      await waitForConnection(client);
      const returnedCandles = await client.loadHistoricalCandles(symbol, granularity, start, end);
      // Enforce the rolling 12-month boundary locally as well as in the provider request.
      const candles = returnedCandles.filter((candle) => candle.epoch >= start && candle.epoch <= end);
      if (requestId !== loadRequestRef.current) return;
      if (candles.length < 20) {
        throw new Error('The provider returned fewer than 20 candles in the available 12-month history for this market and timeframe.');
      }
      setLoadedCandles(candles);
      setCursor(19);
      const actualStartEpoch = candles[0].epoch;
      const actualEndEpoch = candles[candles.length - 1].epoch;
      const actualStart = new Date(actualStartEpoch * 1000).toLocaleString();
      const actualEnd = new Date(actualEndEpoch * 1000).toLocaleString();
      const hasFullYear = actualStartEpoch <= start + 2 * granularity;
      setLoadMessage(`Loaded ${candles.length.toLocaleString()} candles · ${hasFullYear ? 'full rolling 12-month window' : 'shorter history available for this market/timeframe'} · ${actualStart} – ${actualEnd}. Replay is paused; press Play when ready.`);
    } catch (error) {
      if (requestId === loadRequestRef.current) setLoadMessage(error instanceof Error ? error.message : 'Historical data could not be loaded.');
    } finally {
      if (requestId === loadRequestRef.current) setLoading(false);
    }
  }, [symbol, granularity]);

  useEffect(() => {
    void loadHistory();
    return () => { loadRequestRef.current += 1; };
  }, [loadHistory]);

  useEffect(() => {
    if (loadedCandles.length > 0 && cursor >= loadedCandles.length - 1) setPlaying(false);
  }, [cursor, loadedCandles.length]);

  const chartCandles = visibleCandles.slice(-80);
  const chart = useMemo(() => {
    if (!chartCandles.length) return null;
    const high = Math.max(...chartCandles.map((candle) => candle.high));
    const low = Math.min(...chartCandles.map((candle) => candle.low));
    const span = Math.max(high - low, Math.abs(high) * 0.00001, 0.0000001);
    const y = (price: number) => 18 + ((high - price) / span) * 224;
    const step = 760 / chartCandles.length;
    return { high, low, y, step, bars: chartCandles.map((candle, index) => ({
      x: 20 + index * step + step / 2,
      openY: y(candle.open), closeY: y(candle.close), highY: y(candle.high), lowY: y(candle.low),
      up: candle.close >= candle.open,
    })) };
  }, [chartCandles]);

  const copySignal = (signal: Signal) => {
    setSimulated((current) => [...current, {
      id: `${signal.signalEpoch}-${signal.direction}-${current.length}`,
      direction: signal.direction,
      entry: currentCandle?.close ?? signal.levels.entry,
      stop: signal.levels.stopLoss,
      target: signal.levels.tp2,
      epoch: replayEpoch,
    }]);
  };

  return <section className="mt-8 space-y-5">
    <header className="rounded-2xl border border-accent/20 bg-surface/[.04] p-5">
      <p className="text-xs font-bold uppercase tracking-[.2em] text-accent">Historical market replay</p>
      <h2 className="mt-1 text-2xl font-black text-ink">SuperTech AI Backtest</h2>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-ink-2">Every market automatically loads up to the most recent 12 months of history when you select an asset or timeframe. No dates to configure. Older data is excluded and future candles and signals remain hidden until the replay reaches them.</p>
    </header>

    <section className="rounded-2xl border border-line/15 bg-surface/[.035] p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2"><Upload className="h-4 w-4 text-accent"/><h3 className="font-bold text-ink">1. Load historical data</h3></div><span className="rounded-full border border-accent/25 bg-accent/[.06] px-3 py-1 text-[11px] font-bold text-accent">Automatic · Last 12 months</span></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-xs text-ink-2">Market
          <select value={symbol} onChange={(event) => setSymbol(event.target.value)} className="min-h-11 w-full rounded-xl border border-line/15 bg-canvas px-3 text-sm text-ink">
            {assets.filter((item) => item.exchange === 'DERIV' || !item.exchange).map((item) => <option key={item.symbol} value={item.symbol}>{item.name} · {item.symbol}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-xs text-ink-2">Chart timeframe
          <select value={granularity} onChange={(event) => setGranularity(Number(event.target.value))} className="min-h-11 w-full rounded-xl border border-line/15 bg-canvas px-3 text-sm text-ink">
            {HISTORICAL_TIMEFRAMES.map((item) => <option key={item.granularity} value={item.granularity}>{item.label}</option>)}
          </select>
        </label>
        <div className="flex min-h-11 items-center rounded-xl border border-line/10 bg-canvas/40 px-3 text-xs text-ink-2 sm:col-span-2">
          Automatically loading the latest available 12 months · Same rolling cutoff for every asset · No manual date selection.
        </div>
      </div>
      <div className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl border border-accent/20 bg-accent/[.06] px-4 text-sm font-bold text-accent" role="status">
        {loading ? 'Loading historical candles automatically…' : loadedCandles.length ? 'Historical data ready for replay' : 'Waiting for historical data'}
      </div>
      {loadMessage && <p role="status" className="mt-3 rounded-xl border border-line/15 bg-canvas/45 p-3 text-xs leading-5 text-ink-2">{loadMessage}</p>}
    </section>

    {loadedCandles.length > 0 && <>
      <section className="rounded-2xl border border-line/15 bg-surface/[.035] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><p className="text-xs font-bold uppercase tracking-wider text-accent">2. Replay workspace</p><h3 className="mt-1 text-lg font-bold text-ink">{asset?.name ?? symbol} · {timeframe.label}</h3></div>
          <span className="rounded-full border border-line/15 px-3 py-1 text-xs text-ink-2">{cursor + 1} / {loadedCandles.length} candles revealed</span>
        </div>
        <div className="mt-4 overflow-hidden rounded-xl border border-line/10 bg-canvas/70 p-2">
          {chart && <svg viewBox="0 0 800 270" role="img" aria-label={`Historical ${timeframe.label} candlestick chart with ${chartCandles.length} revealed candles`} className="h-auto w-full">
            <line x1="12" x2="788" y1="18" y2="18" stroke="currentColor" opacity=".12"/><line x1="12" x2="788" y1="130" y2="130" stroke="currentColor" opacity=".12"/><line x1="12" x2="788" y1="242" y2="242" stroke="currentColor" opacity=".12"/>
            {chart.bars.map((bar, index) => <g key={chartCandles[index].epoch} stroke={bar.up ? '#22c55e' : '#ef4444'} fill={bar.up ? '#22c55e' : '#ef4444'}>
              <line x1={bar.x} x2={bar.x} y1={bar.highY} y2={bar.lowY} strokeWidth="1.5"/>
              <rect x={bar.x - Math.max(1.5, chart.step * .28)} y={Math.min(bar.openY, bar.closeY)} width={Math.max(3, chart.step * .56)} height={Math.max(1.5, Math.abs(bar.closeY - bar.openY))}/>
            </g>)}
            <text x="16" y="263" fill="currentColor" opacity=".55" fontSize="10">{new Date(chartCandles[0].epoch * 1000).toLocaleString()}</text>
            <text x="784" y="263" textAnchor="end" fill="currentColor" opacity=".55" fontSize="10">{new Date(chartCandles[chartCandles.length - 1].epoch * 1000).toLocaleString()}</text>
          </svg>}
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-ink-2">{currentCandle ? new Date(currentCandle.epoch * 1000).toLocaleString() : 'Waiting'} · Close <strong className="font-mono text-ink">{currentCandle ? formatPrice(currentCandle.close, asset?.digits ?? 4) : '—'}</strong></div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs text-ink-2">Playback speed
              <select value={speed} onChange={(event) => setSpeed(Number(event.target.value))} className="ml-2 min-h-9 rounded-lg border border-line/15 bg-canvas px-2 text-xs text-ink">
                {[1, 2, 5, 10, 20, 30, 50, 75, 100].map((value) => <option key={value} value={value}>{value}×</option>)}
              </select>
            </label>
            <span className="rounded-lg border border-accent/20 bg-accent/[.06] px-2 py-2 text-[10px] font-bold text-accent">{speed} candles/sec</span>
            <button type="button" onClick={() => setCursor((value) => Math.max(19, value - 1))} disabled={playing || cursor <= 19} className="min-h-9 rounded-lg border border-line/15 px-3 text-xs text-ink disabled:opacity-40">Previous</button>
            <button type="button" onClick={() => setCursor((value) => Math.min(loadedCandles.length - 1, value + 1))} disabled={playing || cursor >= loadedCandles.length - 1} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-line/15 px-3 text-xs text-ink disabled:opacity-40"><StepForward className="h-3.5 w-3.5"/> Step</button>
            <button type="button" onClick={() => setPlaying((value) => !value)} disabled={cursor >= loadedCandles.length - 1 && !playing} className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-accent px-4 text-xs font-black text-slate-950 disabled:opacity-40">{playing ? <Pause className="h-3.5 w-3.5"/> : <Play className="h-3.5 w-3.5"/>}{playing ? 'Pause' : 'Play'}</button>
            <button type="button" onClick={() => { setPlaying(false); setCursor(19); setSimulated([]); }} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-line/15 px-3 text-xs text-ink"><RotateCcw className="h-3.5 w-3.5"/> Reset</button>
          </div>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-line/15 bg-surface/[.035] p-4">
          <div className="mb-3 flex items-center justify-between"><h3 className="font-bold text-ink">Historical MA20 crossover signals</h3><span className="text-xs text-ink-3">{signals.length} revealed</span></div>
          <p className="mb-3 text-xs leading-5 text-ink-3">Signals are recalculated from candles revealed up to the replay cursor and use the existing confirmed MA20 crossover rule. They do not use later candles. Cross-timeframe Super Signal grading is not yet included. Copying a signal creates a local practice entry only.</p>
          {signals.length ? <div className="space-y-2">{signals.slice(-8).reverse().map((signal) => <SignalRow key={signal.signalEpoch + signal.direction} signal={signal} digits={asset?.digits ?? 4} onCopy={() => copySignal(signal)}/>)}</div> : <p className="rounded-xl border border-dashed border-line/20 p-4 text-sm text-ink-3">No confirmed MA20 crossover signals have appeared in the revealed candles yet.</p>}
        </div>
        <div className="rounded-2xl border border-line/15 bg-surface/[.035] p-4">
          <h3 className="font-bold text-ink">Simulated practice entries</h3>
          <p className="mt-2 text-xs leading-5 text-ink-3">These local entries are isolated from broker accounts and live trading. No real orders are sent.</p>
          {simulated.length ? <div className="mt-3 space-y-2">{simulated.map((order) => <div key={order.id} className="rounded-xl border border-line/10 bg-canvas/35 p-3 text-xs"><div className="flex justify-between"><strong className={order.direction === 'BUY' ? 'text-up' : 'text-down'}>{order.direction} practice entry</strong><span className="text-ink-3">{new Date(order.epoch * 1000).toLocaleString()}</span></div><p className="mt-2 text-ink-2">Entry {formatPrice(order.entry, asset?.digits ?? 4)} · SL {formatPrice(order.stop, asset?.digits ?? 4)} · TP2 {formatPrice(order.target, asset?.digits ?? 4)}</p></div>)}</div> : <p className="mt-3 rounded-xl border border-dashed border-line/20 p-4 text-sm text-ink-3">Copy a revealed signal to create your first practice entry.</p>}
        </div>
      </section>
    </>}
    <p className="rounded-xl border border-line/10 bg-surface/[.025] p-3 text-[11px] leading-5 text-ink-3">Data availability varies by instrument, timeframe and provider retention. The displayed date range is the range actually returned. This first replay workspace uses Deriv historical candles and the existing confirmed MA20 crossover signal engine; it does not represent tick-by-tick fills or broker execution.</p>
  </section>;
}
