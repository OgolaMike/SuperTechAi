import { lazy, Suspense, useEffect, useRef, useState, type ComponentProps } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDownRight, ArrowUpRight, Clock, Loader2, Minus, Target, TrendingDown, TrendingUp, X } from 'lucide-react';
import { EntryTime, LevelList, STATUS_TEXT, CurrentPrice, statusTone } from '@/components/SignalParts';
import { formatDateTime, STRATEGY_PERIOD, TIMEFRAMES, ULTRA_FAST_CHART_TIMEFRAMES, type Asset, type TfState } from '@/lib/sma';
import type { Signal } from '@/lib/signals';
import type { Candle } from '@/lib/deriv';
const SignalChartSnapshot = lazy(() => import('@/components/SignalChartSnapshot').then((module) => ({ default: module.SignalChartSnapshot })));
import type { SignalLearningModel } from '@/lib/aiLearning';
import { calculateParabolicSar } from '@/lib/parabolicSar';
type DeferredSignalChartSnapshotProps = ComponentProps<typeof SignalChartSnapshot>;

function DeferredSignalChartSnapshot(props: DeferredSignalChartSnapshotProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [shouldRender, setShouldRender] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    if (typeof IntersectionObserver === 'undefined') {
      setShouldRender(true);
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setShouldRender(true);
        observer.disconnect();
      }
    }, { rootMargin: '320px 0px' });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={containerRef} className="min-w-0">
      {shouldRender ? (
        <Suspense fallback={<div className="flex aspect-[1440/620] min-h-[310px] items-center justify-center rounded-xl border border-line/10 bg-surface/[0.03] text-xs text-ink-3">Loading chart…</div>}>
          <DeferredSignalChartSnapshot {...props} />
        </Suspense>
      ) : (
        <div className="flex aspect-[1440/620] min-h-[310px] items-center justify-center rounded-xl border border-line/10 bg-surface/[0.03] px-4 text-center text-xs text-ink-3">
          Chart loads as you scroll closer.
        </div>
      )}
    </div>
  );
}

type Props = {
  asset: Asset;
  tf: TfState;
  loaded: boolean;
  price: number | undefined;
  aiModel?: SignalLearningModel;
  confluenceCount?: number;
  unifiedOnly?: boolean;
  showChart?: boolean;
  higherTimeframeCandle?: Candle;
  higherTimeframeLabel?: string;
  timeframeOptions?: string[];
  onTimeframeChange?: (timeframe: string) => void;
};

export function SignalCard({ asset, tf, loaded, price, confluenceCount, unifiedOnly = false, showChart = true, higherTimeframeCandle, higherTimeframeLabel, timeframeOptions = [...ULTRA_FAST_CHART_TIMEFRAMES, ...TIMEFRAMES].map((item) => item.label), onTimeframeChange }: Props) {
  const [chartOpen, setChartOpen] = useState(false);
  const [clockMinute, setClockMinute] = useState(() => Math.floor(Date.now() / 60000));
  useEffect(() => {
    const timer = window.setInterval(() => {
      const currentMinute = Math.floor(Date.now() / 60000);
      setClockMinute((previous) => previous === currentMinute ? previous : currentMinute);
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);
  // Keep this timeframe's own signal and price levels visible. In unified mode
  // these are contextual levels, not additional dashboard trade instructions.
  const signal = tf.latestSignal;
  const loading = !loaded || tf.candles.length === 0;
  const isWeekend = [0, 6].includes(new Date().getDay());
  const marketGroup = (asset.market ?? '').toLowerCase();
  const weekendTrading = marketGroup.includes('synthetic') || marketGroup.includes('crypto');
  const marketClosed = asset.exchange === 'DERIV' && isWeekend && !weekendTrading;
  const isBuy = signal?.direction === 'BUY';
  const isSell = signal?.direction === 'SELL';
  const trendCandles = tf.candles.map((candle, index) => index === tf.candles.length - 1 && price != null
    ? { ...candle, close: price, high: Math.max(candle.high, price), low: Math.min(candle.low, price) }
    : candle);
  const trendSarValues = calculateParabolicSar(trendCandles);
  const latestTrendCandle = trendCandles[trendCandles.length - 1];
  const latestSar = trendSarValues[trendSarValues.length - 1];
  const psarTrend = latestSar == null || !latestTrendCandle
    ? null
    : latestSar > latestTrendCandle.close ? 'DOWN' : 'UP';
  const trendAligned = psarTrend != null && signal != null
    ? (psarTrend === 'UP' && signal.direction === 'BUY') || (psarTrend === 'DOWN' && signal.direction === 'SELL')
    : null;
  const gradeTone = confluenceCount === 13
    ? 'border-up/60 bg-up/15 text-up shadow-[0_0_22px_rgba(34,197,94,0.18)]'
    : confluenceCount !== undefined && confluenceCount >= 10
      ? 'border-accent/50 bg-accent/10 text-accent'
      : confluenceCount !== undefined && confluenceCount >= 7
        ? 'border-warn/40 bg-warn/10 text-warn'
        : 'border-line/20 bg-surface/[0.04] text-ink-2';

  return (
    <div role={signal ? 'group' : undefined} tabIndex={signal ? 0 : undefined} onClick={(event) => { if (showChart && signal && !(event.target as HTMLElement).closest('button')) setChartOpen(true); }} onKeyDown={(event) => { if (showChart && signal && !(event.target as HTMLElement).closest('button') && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); setChartOpen(true); } }} aria-label={showChart && signal ? `Open live ${asset.fullName} ${tf.label} ${signal.direction} signal chart` : undefined} className={`hud-panel flex min-w-0 flex-col gap-4 overflow-hidden rounded-2xl border bg-surface/[0.03] p-4 transition-all duration-300 hover:bg-surface/[0.05] sm:p-5 ${showChart && signal ? 'cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2' : ''} ${
      isBuy ? 'border-up/30' : isSell ? 'border-down/30' : 'border-line/10'
    }`}>
      <div className="flex min-w-0 flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 max-w-full flex-1">
          <div className="mb-1 break-words whitespace-normal text-xs font-semibold uppercase tracking-wider text-accent" title={asset.fullName}>
            {asset.fullName} <span className="font-medium text-ink-3">({asset.symbol})</span>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-lg font-semibold text-ink">{tf.label}</span>
            <span className="break-words whitespace-normal text-xs uppercase tracking-wider text-ink-3">{tf.role}</span>
          </div>
          {signal && showChart && <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-accent/100">{unifiedOnly ? 'This timeframe’s own entry, stop and targets · tap for chart' : 'Tap anywhere to open live chart'}</p>}
        </div>
        {signal && (
          <span className={`max-w-full whitespace-normal break-words rounded-full border px-2.5 py-1 text-[11px] font-semibold leading-relaxed sm:px-3 sm:text-xs ${statusTone(signal.outcome.status)}`}>
            {STATUS_TEXT[signal.outcome.status]}
          </span>
        )}
      </div>

      {signal ? (
        <>
          {unifiedOnly && <div className="rounded-lg border border-accent/20 bg-accent/[0.045] px-3 py-2 text-[11px] leading-relaxed text-ink-2">Timeframe-specific levels · {tf.label}. These levels are tracked independently; the unified H4 decision remains the primary dashboard instruction.</div>}
          <div className="flex min-w-0 items-start gap-3">
            <div className={`flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-xl border ${
              isBuy ? 'border-up/40 bg-up/10' : 'border-down/40 bg-down/10'
            }`}>
              {isBuy ? <ArrowUpRight className="h-7 w-7 text-up" /> : <ArrowDownRight className="h-7 w-7 text-down" />}
            </div>
            <div className="min-w-0">
              <div className={`text-xl font-bold tracking-tight sm:text-2xl ${isBuy ? 'text-up' : 'text-down'}`}>
                {signal.direction === 'BUY' ? 'BUY — UP' : 'SELL — DOWN'}
              </div>
            </div>
          </div>

          {!unifiedOnly && confluenceCount !== undefined && (
            <div className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 px-4 py-3 ${gradeTone}`}>
              <div className="min-w-0 flex-1">
                <div className="break-words text-[10px] font-bold uppercase leading-relaxed tracking-[0.12em] opacity-80">13-timeframe signal grade</div>
                <div className="mt-0.5 text-xs opacity-80">{confluenceCount === 13 ? 'SUPER SIGNAL · All timeframes agree' : confluenceCount >= 10 ? 'Strong alignment' : confluenceCount >= 7 ? 'Moderate alignment' : 'Limited alignment'}</div>
              </div>
              <div className="text-3xl font-black tabular-nums">{confluenceCount}<span className="text-lg font-bold opacity-70">/13</span></div>
            </div>
          )}

          <div data-testid="psar-follow-trend-analysis" className={`rounded-xl border-2 p-3 shadow-lg ${psarTrend === 'UP' ? 'border-blue-300 bg-blue-700 text-white shadow-blue-500/30' : psarTrend === 'DOWN' ? 'border-red-300 bg-red-700 text-white shadow-red-500/30' : 'border-slate-400 bg-slate-700 text-white'}`}>
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2">
                {psarTrend === 'UP' ? <TrendingUp className="h-6 w-6 shrink-0 text-white" /> : psarTrend === 'DOWN' ? <TrendingDown className="h-6 w-6 shrink-0 text-white" /> : <Minus className="h-6 w-6 shrink-0 text-white" />}
                <div className="min-w-0">
                  <p className="text-[10px] font-extrabold uppercase tracking-[.12em] text-white">Parabolic SAR · Follow the trend</p>
                  <p className="truncate text-base font-extrabold text-white">{psarTrend === 'UP' ? 'Bullish trend' : psarTrend === 'DOWN' ? 'Bearish trend' : 'Building trend history'}</p>
                </div>
              </div>
              <div className="shrink-0 text-right">
                <span className="text-xl font-black tracking-wide text-white">{psarTrend === 'UP' ? 'UPTREND' : psarTrend === 'DOWN' ? 'DOWNTREND' : '—'}</span>
                <p className="text-[10px] font-bold text-white">Step 0.009 · Max 0.0020</p>
              </div>
            </div>
            <div className="mt-3 border-t border-white/40 pt-2 text-xs font-semibold leading-relaxed text-white">
              {psarTrend == null
                ? 'Waiting for enough candles to establish the Parabolic SAR trend.'
                : `SAR is ${psarTrend === 'UP' ? 'below' : 'above'} current price, indicating a ${psarTrend === 'UP' ? 'bullish' : 'bearish'} trend.`}
              {trendAligned === true ? ' Current signal follows the SAR trend.'
                : trendAligned === false ? ' Current signal is against the SAR trend; use caution.'
                : ''}
            </div>
            {trendAligned != null && (
              <div className={`mt-2 inline-flex rounded-md border px-2 py-1 text-[10px] font-black tracking-wide ${trendAligned ? 'border-white bg-white text-emerald-800' : 'border-white bg-white text-red-800'}`}>
                {trendAligned ? 'SIGNAL ALIGNED WITH TREND' : 'COUNTER-TREND SIGNAL'}
              </div>
            )}
            <p className="mt-2 border-t border-white/30 pt-2 text-[10px] font-medium text-white">Trend context only · Uses the same Parabolic SAR settings and direction shown on the chart. It does not change signal entries or targets.</p>
          </div>

          <EntryTime epoch={signal.signalEpoch} direction={signal.direction} />
          <CurrentPrice price={price} entry={signal.levels.entry} direction={signal.direction} digits={asset.digits} />
          <LevelList rows={buildRows(signal)} digits={asset.digits} />
          {showChart && <DeferredSignalChartSnapshot candles={tf.chartCandles?.length ? tf.chartCandles : tf.candles} breakRetestCandles={tf.candles} levels={signal.levels} targetHitEpochs={{ tp1: signal.outcome.tp1Epoch, tp2: signal.outcome.tp2Epoch, tp3: signal.outcome.tp3Epoch }} signalEpoch={signal.signalEpoch} direction={signal.direction} timeframe={tf.label} granularity={tf.granularity} digits={asset.digits} assetName={asset.fullName} symbol={asset.symbol} anchorId={`signal-chart-${encodeURIComponent(asset.symbol)}-${tf.granularity}`} livePrice={price} higherTimeframeCandle={higherTimeframeCandle} higherTimeframeLabel={higherTimeframeLabel} timeframeOptions={timeframeOptions} onTimeframeChange={onTimeframeChange} />}

          {signal.outcome.tp3Epoch != null && (
            <div className="flex items-center gap-2 rounded-xl border border-warn/30 bg-warn/10 px-4 py-3 text-sm font-semibold text-warn">
              <Target className="h-4 w-4 flex-shrink-0" />
              <span>TAKE PROFIT 3 reached at {formatDateTime(signal.outcome.tp3Epoch)}. This signal is complete.</span>
            </div>
          )}
        </>
      ) : unifiedOnly ? (
        <div className="space-y-3">
          <DeferredSignalChartSnapshot candles={tf.chartCandles?.length ? tf.chartCandles : tf.candles} breakRetestCandles={tf.candles} timeframe={tf.label} granularity={tf.granularity} digits={asset.digits} assetName={asset.fullName} symbol={asset.symbol} anchorId={`signal-chart-${encodeURIComponent(asset.symbol)}-${tf.granularity}`} livePrice={price} higherTimeframeCandle={higherTimeframeCandle} higherTimeframeLabel={higherTimeframeLabel} timeframeOptions={timeframeOptions} onTimeframeChange={onTimeframeChange} />
          <p className="text-xs text-ink-3">{tf.candles.length < STRATEGY_PERIOD
            ? `Building analysis · ${tf.candles.length}/${STRATEGY_PERIOD} completed candles. No SMA360 cross is evaluated until the full history is available.`
            : tf.granularity < 60
              ? 'Fast live chart only. This interval does not change the 13-timeframe signal calculations.'
              : 'This timeframe contributes to the single unified decision. It does not issue a separate dashboard trade instruction.'}</p>
        </div>
      ) : tf.granularity === 86400 && marketClosed ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line/15 px-4 py-8 text-center"><div className="text-base font-semibold text-ink-2">Market closed</div><div className="text-sm text-ink-3">This market is closed for the weekend. Signals will update when it reopens.</div></div>
      ) : tf.granularity === 86400 ? (
        <DailyCandlesEmptyState candles={tf.chartCandles?.length ? tf.chartCandles : tf.candles} assetName={asset.fullName} digits={asset.digits} loading={loading} livePrice={price} higherTimeframeCandle={higherTimeframeCandle} higherTimeframeLabel={higherTimeframeLabel} timeframeOptions={timeframeOptions} onTimeframeChange={onTimeframeChange} />
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line/15 px-4 py-8 text-center">
          {loading ? <Loader2 className="h-6 w-6 animate-spin text-ink-3" /> : <Minus className="h-6 w-6 text-ink-3" />}
          <div className="text-base font-semibold text-ink-2">{marketClosed ? 'Market closed' : loading ? 'Loading market data' : 'No new signal'}</div>
          <div className="text-sm text-ink-3">
            {marketClosed ? 'This market is closed for the weekend. Signals will update when it reopens.' : loading ? 'Waiting for recent price data.' : 'Price has not crossed SMA360 yet. A live cross is signalled immediately.'}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-line/10 pt-3 text-xs leading-relaxed text-ink-2">
        <Clock className="h-3.5 w-3.5 flex-shrink-0 text-ink-3" />
        <span>Last update: {new Date(clockMinute * 60000).toLocaleString(undefined, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })}</span>
      </div>
      {showChart && chartOpen && signal && createPortal((
        <div className="fixed inset-0 z-[100] overflow-y-auto bg-[#050914]/95 p-3 backdrop-blur-md sm:p-6" onClick={(event) => event.stopPropagation()}>
          <div className="mx-auto flex min-h-full w-full max-w-7xl flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/15 bg-[#0c1423] p-4 text-white shadow-2xl">
              <div className="min-w-0">
                <p className="break-words text-xs font-semibold uppercase tracking-[0.18em] text-cyan-200">Live signal detail</p>
                <h2 className="mt-1 break-words text-lg font-bold sm:text-2xl">{asset.fullName} <span className="text-sm font-medium text-slate-400">({asset.symbol})</span></h2>
                <p className={`mt-1 text-sm font-bold ${isBuy ? 'text-blue-300' : 'text-rose-300'}`}>{signal.direction === 'BUY' ? 'BUY — UP' : 'SELL — DOWN'} · {tf.label}</p>
              </div>
              <button type="button" onClick={() => setChartOpen(false)} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/20 bg-white/5 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10" aria-label="Close live signal chart"><X className="h-4 w-4" /> Close</button>
            </div>
            <DeferredSignalChartSnapshot candles={tf.chartCandles?.length ? tf.chartCandles : tf.candles} breakRetestCandles={tf.candles} levels={signal.levels} targetHitEpochs={{ tp1: signal.outcome.tp1Epoch, tp2: signal.outcome.tp2Epoch, tp3: signal.outcome.tp3Epoch }} signalEpoch={signal.signalEpoch} direction={signal.direction} timeframe={tf.label} granularity={tf.granularity} digits={asset.digits} assetName={asset.fullName} symbol={asset.symbol} anchorId={`signal-detail-chart-${encodeURIComponent(asset.symbol)}-${tf.granularity}`} livePrice={price} higherTimeframeCandle={higherTimeframeCandle} higherTimeframeLabel={higherTimeframeLabel} timeframeOptions={timeframeOptions} onTimeframeChange={onTimeframeChange} />
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-white/10 bg-[#0c1423] p-3 text-white"><p className="text-[10px] font-semibold uppercase text-slate-400">Entry</p><p className="mt-1 break-all font-mono text-sm font-bold tabular-nums">{signal.levels.entry.toFixed(asset.digits)}</p></div>
              <div className="rounded-xl border border-rose-400/20 bg-[#0c1423] p-3 text-white"><p className="text-[10px] font-semibold uppercase text-rose-300">Stop loss</p><p className="mt-1 break-all font-mono text-sm font-bold tabular-nums">{signal.levels.stopLoss.toFixed(asset.digits)}</p></div>
              <div className="rounded-xl border border-emerald-400/20 bg-[#0c1423] p-3 text-white"><p className="text-[10px] font-semibold uppercase text-emerald-300">Take profit 1</p><p className="mt-1 break-all font-mono text-sm font-bold tabular-nums">{signal.levels.tp1.toFixed(asset.digits)}</p></div>
              <div className="rounded-xl border border-emerald-400/20 bg-[#0c1423] p-3 text-white"><p className="text-[10px] font-semibold uppercase text-emerald-300">Take profit 3</p><p className="mt-1 break-all font-mono text-sm font-bold tabular-nums">{signal.levels.tp3.toFixed(asset.digits)}</p></div>
            </div>
            <p className="pb-4 text-center text-xs leading-relaxed text-slate-400">Live market data updates as new prices and candles arrive. A signal is not a guarantee of profit.</p>
          </div>
        </div>
      ), document.body)}
    </div>
  );
}

function buildRows(signal: Signal) {
  const { levels, outcome } = signal;
  return [
    { label: 'Suggested entry', hint: 'Price where the signal started.', value: levels.entry, hitEpoch: null, tone: 'text-ink' },
    { label: 'Stop-loss', hint: 'Exit here to limit the loss.', value: levels.stopLoss, hitEpoch: outcome.slEpoch, tone: 'text-down' },
    { label: 'Take-profit 1', hint: 'First profit level.', value: levels.tp1, hitEpoch: outcome.tp1Epoch, tone: 'text-up' },
    { label: 'Take-profit 2', hint: 'Second profit level.', value: levels.tp2, hitEpoch: outcome.tp2Epoch, tone: 'text-up' },
    { label: 'TAKE PROFIT 3', hint: 'Third profit target.', value: levels.tp3, hitEpoch: outcome.tp3Epoch, tone: 'text-up' },
  ];
}


function DailyCandlesEmptyState({ candles, assetName, digits, loading, livePrice, higherTimeframeCandle, higherTimeframeLabel, timeframeOptions, onTimeframeChange }: {
  candles: Candle[];
  assetName: string;
  digits: number;
  loading: boolean;
  livePrice?: number;
  higherTimeframeCandle?: Candle;
  higherTimeframeLabel?: string;
  timeframeOptions?: string[];
  onTimeframeChange?: (timeframe: string) => void;
}) {
  if (candles.length < 2) {
    return (
      <div className="rounded-xl border border-line/20 bg-surface/[0.03] px-4 py-8 text-center text-xs text-ink-3">
        {loading ? 'Loading daily candle history…' : 'Daily candle history is not available yet.'}
      </div>
    );
  }

  return (
    <DeferredSignalChartSnapshot
      candles={candles}
      breakRetestCandles={candles}
      timeframe="D1"
      granularity={86400}
      digits={digits}
      assetName={assetName}
      symbol=""
      anchorId={`daily-chart-${encodeURIComponent(assetName)}`}
      livePrice={livePrice}
      higherTimeframeCandle={higherTimeframeCandle}
      higherTimeframeLabel={higherTimeframeLabel}
      timeframeOptions={timeframeOptions}
      onTimeframeChange={onTimeframeChange}
    />
  );
}
