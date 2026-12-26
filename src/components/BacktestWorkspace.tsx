import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Pause, Play, RotateCcw, StepForward, Upload } from 'lucide-react';
import { DerivClient, type Candle, type HistoricalLoadProgress } from '@/lib/deriv';
import { STRATEGY_PERIOD, type Asset, type Timeframe } from '@/lib/sma';
import { computeBacktestSignalCandidates, evaluateBacktestSignalsAtCursor } from '@/lib/backtestAnalysis';
import type { Signal } from '@/lib/signals';
import { BacktestTradingTerminal, type BacktestTradeMarker } from '@/components/BacktestTradingTerminal';
import { SignalChartSnapshot } from '@/components/SignalChartSnapshot';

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

const AUTOMATIC_HISTORY_DAYS = 365;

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

function buildReplayContextCandle(candles: Candle[], sourceGranularity: number, targetGranularity: number, replayEpoch: number): Candle | undefined {
  if (!candles.length || targetGranularity <= sourceGranularity || !replayEpoch) return undefined;
  const weekOffset = targetGranularity === 604800 ? 3 * 86400 : 0;
  const bucketEpoch = Math.floor((replayEpoch + weekOffset) / targetGranularity) * targetGranularity - weekOffset;
  const bucket = candles.filter((candle) => Math.floor((candle.epoch + weekOffset) / targetGranularity) * targetGranularity - weekOffset === bucketEpoch);
  if (!bucket.length) return undefined;
  const ordered = [...bucket].sort((a, b) => a.epoch - b.epoch);
  const latest = ordered[ordered.length - 1];
  return {
    epoch: bucketEpoch,
    open: ordered[0].open,
    high: Math.max(...ordered.map((candle) => candle.high)),
    low: Math.min(...ordered.map((candle) => candle.low)),
    close: latest.close,
    symbol: latest.symbol,
  };
}

function replayContextTimeframe(granularity: number): { granularity: number; label: string } | undefined {
  // H12 is the maximum chart timeframe and intentionally has no extra context candle.
  if (granularity === 43200) return undefined;
  if (granularity < 14400) return { granularity: 14400, label: 'H4' };
  if (granularity === 14400 || granularity === 86400) return { granularity: 604800, label: 'W1' };
  return undefined;
}

function formatPrice(value: number, digits: number) {
  return value.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

function SignalRow({ signal, digits }: { signal: Signal; digits: number }) {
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
  </article>;
}

export function BacktestWorkspace({ assets }: { assets: Asset[] }) {
  const [symbol, setSymbol] = useState(assets[0]?.symbol ?? 'R_25');
  const [granularity, setGranularity] = useState(900);
  const [loadedCandles, setLoadedCandles] = useState<Candle[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadMessage, setLoadMessage] = useState('');
  const [loadProgress, setLoadProgress] = useState<HistoricalLoadProgress | null>(null);
  const [cursor, setCursor] = useState(STRATEGY_PERIOD - 1);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const spread = 0;
  const [tradeMarkers, setTradeMarkers] = useState<BacktestTradeMarker[]>([]);
  const [showTradeHistoryOnChart, setShowTradeHistoryOnChart] = useState(true);
  const clientRef = useRef<DerivClient | null>(null);
  const asset = assets.find((item) => item.symbol === symbol);
  const timeframe = HISTORICAL_TIMEFRAMES.find((item) => item.granularity === granularity)!;
  const visibleCandles = useMemo(() => loadedCandles.slice(0, cursor + 1), [loadedCandles, cursor]);
  const replayEpoch = visibleCandles.length
    ? Math.min(visibleCandles[visibleCandles.length - 1].epoch + granularity, Math.floor(Date.now() / 1000))
    : 0;
  const signalCandidates = useMemo(
    () => computeBacktestSignalCandidates(timeframe, loadedCandles),
    [timeframe, loadedCandles],
  );
  const signals = useMemo(
    () => evaluateBacktestSignalsAtCursor(signalCandidates, visibleCandles, replayEpoch),
    [signalCandidates, visibleCandles, replayEpoch],
  );
  const currentCandle = visibleCandles[visibleCandles.length - 1] ?? null;
  const replayContext = replayContextTimeframe(granularity);
  const higherTimeframeCandle = replayContext
    ? buildReplayContextCandle(visibleCandles, granularity, replayContext.granularity, currentCandle?.epoch ?? 0)
    : undefined;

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
    setLoadProgress(null);
    setLoadedCandles([]);
    
    try {
      const end = Math.floor(Date.now() / 1000);
      const start = end - AUTOMATIC_HISTORY_DAYS * 86400;
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
        throw new Error('The end date must be after the start date.');
      }
      const client = new DerivClient();
      clientRef.current?.stop();
      clientRef.current = client;
      client.start();
      await waitForConnection(client);
      const candles = await client.loadHistoricalCandles(symbol, granularity, start, end, 5000, (progress) => {
        setLoadProgress(progress);
        const oldest = progress.oldestLoaded
          ? new Date(progress.oldestLoaded * 1000).toLocaleDateString()
          : '—';
        setLoadMessage(`Downloading history · ${progress.candlesLoaded.toLocaleString()} candles · page ${progress.pagesLoaded} · earliest loaded ${oldest}`);
      });
      if (candles.length < STRATEGY_PERIOD) {
        throw new Error('The provider returned fewer than 360 candles. Choose a wider date range or another timeframe.');
      }
      setLoadedCandles(candles);
      setLoadProgress(null);
      setCursor(STRATEGY_PERIOD - 1);
      const actualStart = new Date(candles[0].epoch * 1000).toLocaleString();
      const actualEnd = new Date(candles[candles.length - 1].epoch * 1000).toLocaleString();
      setLoadMessage(`Loaded ${candles.length.toLocaleString()} candles · requested up to ${AUTOMATIC_HISTORY_DAYS} days · available data: ${actualStart} – ${actualEnd}. Replay is paused; press Play when ready.`);
    } catch (error) {
      setLoadMessage(error instanceof Error ? error.message : 'Historical data could not be loaded.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (loadedCandles.length > 0 && cursor >= loadedCandles.length - 1) setPlaying(false);
  }, [cursor, loadedCandles.length]);

  const latestSignal = signals[signals.length - 1] ?? null;
  const historyProgressPercent = loadProgress
    ? Math.min(100, Math.max(0, ((loadProgress.requestedEnd - (loadProgress.oldestLoaded ?? loadProgress.requestedEnd)) / (loadProgress.requestedEnd - loadProgress.requestedStart)) * 100))
    : 0;


  return <section className="mt-8 space-y-5">
    <header className="rounded-2xl border border-accent/20 bg-surface/[.04] p-5">
      <p className="text-xs font-bold uppercase tracking-[.2em] text-accent">Historical market replay</p>
      <h2 className="mt-1 text-2xl font-black text-ink">SuperTech AI Backtest</h2>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-ink-2">Load the selected market's historical candles first. Inspect the available data, then start the replay manually. Future candles and future signals remain hidden until the replay reaches them.</p>
    </header>

    <section className="rounded-2xl border border-line/15 bg-surface/[.035] p-4 sm:p-5">
      <div className="mb-4 flex items-center gap-2"><Upload className="h-4 w-4 text-accent"/><h3 className="font-bold text-ink">1. Load historical data</h3></div>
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
      </div>
      <p className="mt-3 text-xs leading-5 text-ink-3">SuperTech AI automatically requests up to the latest 12 months ({AUTOMATIC_HISTORY_DAYS} days) of available history. Actual coverage depends on the selected instrument and provider.</p>
      <button type="button" disabled={loading || !symbol} onClick={() => void loadHistory()} className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-black text-slate-950 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto">
        {loading ? 'Loading historical candles…' : 'Load historical data'} <ArrowRight className="h-4 w-4"/>
      </button>
      {loadMessage && <p role="status" aria-live="polite" className="mt-3 rounded-xl border border-line/15 bg-canvas/45 p-3 text-xs leading-5 text-ink-2">{loadMessage}</p>}
      {loading && loadProgress && <div className="mt-3 space-y-1.5">
        <div className="flex items-center justify-between text-[10px] text-ink-3"><span>Historical coverage fetched</span><span>{historyProgressPercent.toFixed(1)}%</span></div>
        <div className="h-2 overflow-hidden rounded-full bg-line/15"><div className="h-full rounded-full bg-accent transition-[width] duration-300" style={{ width: `${historyProgressPercent}%` }}/></div>
      </div>}
    </section>

    {loadedCandles.length > 0 && <>
      <section className="rounded-2xl border border-line/15 bg-surface/[.035] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><p className="text-xs font-bold uppercase tracking-wider text-accent">2. Replay workspace</p><h3 className="mt-1 text-lg font-bold text-ink">{asset?.name ?? symbol} · {timeframe.label}</h3></div>
          <span className="rounded-full border border-line/15 px-3 py-1 text-xs text-ink-2">{cursor + 1} / {loadedCandles.length} candles revealed</span>
        </div>
        <div className="mt-4 overflow-hidden rounded-xl border border-line/10 bg-canvas/70 p-2 sm:p-3">
          <div className="mb-2 flex justify-end">
            <button type="button" aria-pressed={showTradeHistoryOnChart} onClick={() => setShowTradeHistoryOnChart((visible) => !visible)} className="min-h-9 rounded-lg border border-line/15 px-3 text-xs font-bold text-ink transition-colors hover:border-accent/40">
              {showTradeHistoryOnChart ? "Hide trade history on chart" : "Show trade history on chart"}
            </button>
          </div>
          <SignalChartSnapshot
            candles={visibleCandles}
            levels={latestSignal?.levels}
            signalEpoch={latestSignal?.signalEpoch}
            direction={latestSignal?.direction}
            timeframe={timeframe.label}
            granularity={granularity}
            digits={asset?.digits ?? 4}
            assetName={asset?.name ?? symbol}
            symbol={symbol}
            anchorId={`backtest-${symbol}-${granularity}`}
            livePrice={currentCandle?.close}
            higherTimeframeCandle={higherTimeframeCandle}
            higherTimeframeLabel={replayContext?.label}
            tradeMarkers={showTradeHistoryOnChart ? tradeMarkers : []}
          />
        </div>
        <div className="mt-3 space-y-2">
          <div className="flex items-center justify-between text-[11px] text-ink-3"><span>Replay position</span><span>{Math.max(0, cursor - (STRATEGY_PERIOD - 1)).toLocaleString()} candles into session</span></div>
          <input aria-label="Replay position" type="range" min={STRATEGY_PERIOD - 1} max={Math.max(STRATEGY_PERIOD - 1, loadedCandles.length - 1)} value={cursor} onChange={(event) => setCursor(Number(event.target.value))} disabled={playing} className="w-full accent-[var(--color-accent)] disabled:opacity-40"/>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-ink-2">{currentCandle ? new Date(currentCandle.epoch * 1000).toLocaleString() : 'Waiting'} · Close <strong className="font-mono text-ink">{currentCandle ? formatPrice(currentCandle.close, asset?.digits ?? 4) : '—'}</strong></div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs text-ink-2">Speed
              <select value={speed} onChange={(event) => setSpeed(Number(event.target.value))} className="ml-2 min-h-9 rounded-lg border border-line/15 bg-canvas px-2 text-xs text-ink">
                {[1, 2, 5, 10, 25, 50].map((value) => <option key={value} value={value}>{value}×</option>)}
              </select>
            </label>
            <button type="button" onClick={() => setCursor((value) => Math.max(STRATEGY_PERIOD - 1, value - 1))} disabled={playing || cursor <= STRATEGY_PERIOD - 1} className="min-h-9 rounded-lg border border-line/15 px-3 text-xs text-ink disabled:opacity-40">Previous</button>
            <button type="button" onClick={() => setCursor((value) => Math.min(loadedCandles.length - 1, value + 1))} disabled={playing || cursor >= loadedCandles.length - 1} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-line/15 px-3 text-xs text-ink disabled:opacity-40"><StepForward className="h-3.5 w-3.5"/> Step</button>
            <button type="button" onClick={() => setPlaying((value) => !value)} disabled={cursor >= loadedCandles.length - 1 && !playing} className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-accent px-4 text-xs font-black text-slate-950 disabled:opacity-40">{playing ? <Pause className="h-3.5 w-3.5"/> : <Play className="h-3.5 w-3.5"/>}{playing ? 'Pause' : 'Play'}</button>
            <button type="button" onClick={() => { setPlaying(false); setCursor(STRATEGY_PERIOD - 1); }} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-line/15 px-3 text-xs text-ink"><RotateCcw className="h-3.5 w-3.5"/> Reset</button>
          </div>
        </div>
      </section>

      <BacktestTradingTerminal key={`${symbol}-${loadedCandles[0]?.epoch ?? 0}-${loadedCandles.length}`} replayKey={`${symbol}:${granularity}:${loadedCandles[0]?.epoch ?? 0}:${loadedCandles.length}`} symbol={symbol} digits={asset?.digits ?? 4} candle={currentCandle} candles={visibleCandles} spread={spread} onPositionsChange={setTradeMarkers}/>

      <section className="rounded-2xl border border-line/15 bg-surface/[.035] p-4">
        <div className="mb-3 flex items-center justify-between"><h3 className="font-bold text-ink">Historical MA360 crossover signals</h3><span className="text-xs text-ink-3">{signals.length} revealed</span></div>
        <p className="mb-3 text-xs leading-5 text-ink-3">Signals are recalculated from candles revealed up to the replay cursor and use the existing confirmed MA360 crossover rule. They do not use later candles. Cross-timeframe Super Signal grading is not yet included. Signals are educational references; open any position manually in the virtual terminal.</p>
        {signals.length ? <div className="space-y-2">{signals.slice(-8).reverse().map((signal) => <SignalRow key={signal.signalEpoch + signal.direction} signal={signal} digits={asset?.digits ?? 4}/>)}</div> : <p className="rounded-xl border border-dashed border-line/20 p-4 text-sm text-ink-3">No confirmed MA360 crossover signals have appeared in the revealed candles yet.</p>}
      </section>
    </>}
    <p className="rounded-xl border border-line/10 bg-surface/[.025] p-3 text-[11px] leading-5 text-ink-3">Data availability varies by instrument, timeframe and provider retention. The displayed date range is the range actually returned. This first replay workspace uses Deriv historical candles and the existing confirmed MA360 crossover signal engine; it does not represent tick-by-tick fills or broker execution.</p>
  </section>;
}
