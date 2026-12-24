import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Pause, Play, RotateCcw, StepForward, Upload } from 'lucide-react';
import { DerivClient, type Candle } from '@/lib/deriv';
import { computeTfState, type Asset, type Timeframe } from '@/lib/sma';
import type { Signal } from '@/lib/signals';
import { VirtualTradingPanel } from '@/components/VirtualTradingPanel';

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

function localDate(daysAgo = 0) {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60000).toISOString().slice(0, 10);
}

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
  const [startDate, setStartDate] = useState(localDate(30));
  const [endDate, setEndDate] = useState(localDate());
  const [loadedCandles, setLoadedCandles] = useState<Candle[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadMessage, setLoadMessage] = useState('');
  const [cursor, setCursor] = useState(19);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [simulated, setSimulated] = useState<Array<{ id: string; direction: string; entry: number; stop: number; target: number; epoch: number }>>([]);
  const [spread, setSpread] = useState(0);
  const [accountActive, setAccountActive] = useState(false);
  const clientRef = useRef<DerivClient | null>(null);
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
    const timer = window.setInterval(() => {
      setCursor((current) => {
        if (current >= loadedCandles.length - 1) return current;
        return current + 1;
      });
    }, Math.max(50, Math.round(1000 / speed)));
    return () => window.clearInterval(timer);
  }, [playing, speed, loadedCandles.length]);

  useEffect(() => () => {
    clientRef.current?.stop();
    clientRef.current = null;
  }, []);

  const loadHistory = async () => {
    setPlaying(false);
    setLoading(true);
    setLoadMessage('');
    setLoadedCandles([]);
    setSimulated([]);
    try {
      const start = Math.floor(new Date(startDate + 'T00:00:00').getTime() / 1000);
      const end = Math.floor(new Date(endDate + 'T23:59:59').getTime() / 1000);
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
        throw new Error('The end date must be after the start date.');
      }
      const client = new DerivClient();
      clientRef.current?.stop();
      clientRef.current = client;
      client.start();
      await waitForConnection(client);
      const candles = await client.loadHistoricalCandles(symbol, granularity, start, end);
      if (candles.length < 20) {
        throw new Error('The provider returned fewer than 20 candles. Choose a wider date range or another timeframe.');
      }
      setLoadedCandles(candles);
      setCursor(19);
      const actualStart = new Date(candles[0].epoch * 1000).toLocaleString();
      const actualEnd = new Date(candles[candles.length - 1].epoch * 1000).toLocaleString();
      setLoadMessage(`Loaded ${candles.length.toLocaleString()} candles · available data: ${actualStart} – ${actualEnd}. Replay is paused; press Play when ready.`);
    } catch (error) {
      setLoadMessage(error instanceof Error ? error.message : 'Historical data could not be loaded.');
    } finally {
      setLoading(false);
    }
  };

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
      <p className="mt-2 max-w-3xl text-sm leading-6 text-ink-2">Load the selected market's historical candles first. Inspect the available data, then start the replay manually. Future candles and future signals remain hidden until the replay reaches them.</p>
    </header>

    <section className="rounded-2xl border border-line/15 bg-surface/[.035] p-4 sm:p-5">
      <div className="mb-4 flex items-center gap-2"><Upload className="h-4 w-4 text-accent"/><h3 className="font-bold text-ink">1. Load historical data</h3></div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
        <label className="space-y-1 text-xs text-ink-2">Start date
          <input type="date" value={startDate} max={endDate} onChange={(event) => setStartDate(event.target.value)} className="min-h-11 w-full rounded-xl border border-line/15 bg-canvas px-3 text-sm text-ink"/>
        </label>
        <label className="space-y-1 text-xs text-ink-2">End date
          <input type="date" value={endDate} min={startDate} max={localDate()} onChange={(event) => setEndDate(event.target.value)} className="min-h-11 w-full rounded-xl border border-line/15 bg-canvas px-3 text-sm text-ink"/>
        </label>
      </div>
      <button type="button" disabled={loading || !symbol} onClick={() => void loadHistory()} className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-black text-slate-950 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto">
        {loading ? 'Loading historical candles…' : 'Load historical data'} <ArrowRight className="h-4 w-4"/>
      </button>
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
            <label className="text-xs text-ink-2">Speed
              <select value={speed} onChange={(event) => setSpeed(Number(event.target.value))} className="ml-2 min-h-9 rounded-lg border border-line/15 bg-canvas px-2 text-xs text-ink">
                {[1, 2, 5, 10, 25, 50].map((value) => <option key={value} value={value}>{value}×</option>)}
              </select>
            </label>
            <button type="button" onClick={() => setCursor((value) => Math.max(19, value - 1))} disabled={playing || cursor <= 19 || accountActive} className="min-h-9 rounded-lg border border-line/15 px-3 text-xs text-ink disabled:opacity-40">Previous</button>
            <button type="button" onClick={() => setCursor((value) => Math.min(loadedCandles.length - 1, value + 1))} disabled={playing || cursor >= loadedCandles.length - 1} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-line/15 px-3 text-xs text-ink disabled:opacity-40"><StepForward className="h-3.5 w-3.5"/> Step</button>
            <button type="button" onClick={() => setPlaying((value) => !value)} disabled={cursor >= loadedCandles.length - 1 && !playing} className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-accent px-4 text-xs font-black text-slate-950 disabled:opacity-40">{playing ? <Pause className="h-3.5 w-3.5"/> : <Play className="h-3.5 w-3.5"/>}{playing ? 'Pause' : 'Play'}</button>
            <button type="button" onClick={() => { setPlaying(false); setCursor(19); setSimulated([]); }} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-line/15 px-3 text-xs text-ink"><RotateCcw className="h-3.5 w-3.5"/> Reset</button>
          </div>
        </div>
      </section>

      <VirtualTradingPanel symbol={symbol} digits={asset?.digits ?? 4} candle={currentCandle} spread={spread} onSpreadChange={setSpread} onAccountActiveChange={setAccountActive}/>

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
