import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDownRight, ArrowUpRight, Clock, Loader2, Minus, Target, X } from 'lucide-react';
import { EntryTime, STATUS_TEXT, CurrentPrice, directionExplanation, statusTone } from '@/components/SignalParts';
import { getAiPatternScore, type SignalLearningModel } from '@/lib/aiLearning';
import { formatDateTime, type Asset, type TfState } from '@/lib/sma';
import type { Signal } from '@/lib/signals';
import type { Candle } from '@/lib/deriv';
const SignalChartSnapshot = lazy(() => import('@/components/SignalChartSnapshot').then((module) => ({ default: module.SignalChartSnapshot })));

type DeferredSignalChartProps = {
  candles: Candle[];
  levels?: Signal['levels'];
  signalEpoch?: number;
  direction?: Signal['direction'];
  timeframe: string;
  granularity?: number;
  digits: number;
  assetName: string;
  symbol: string;
  anchorId: string;
  livePrice?: number;
};

function DeferredSignalChartSnapshot(props: DeferredSignalChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [shouldRender, setShouldRender] = useState(false);

  useEffect(() => {
    if (shouldRender) return;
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
  }, [shouldRender]);

  return (
    <div ref={containerRef} className="min-w-0">
      {shouldRender ? (
        <Suspense fallback={<div className="flex min-h-[310px] items-center justify-center rounded-xl border border-line/10 bg-surface/[0.03] text-xs text-ink-3">Loading chart…</div>}>
          <SignalChartSnapshot {...props} />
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
  aiModel: SignalLearningModel;
  confluenceCount?: number;
  unifiedOnly?: boolean;
};

export function SignalCard({ asset, tf, loaded, price, aiModel, confluenceCount, unifiedOnly = false }: Props) {
  const [chartOpen, setChartOpen] = useState(false);
  const signal = tf.latestSignal;
  const loading = !loaded || tf.candles.length === 0;
  const isWeekend = [0, 6].includes(new Date().getDay());
  const marketGroup = (asset.market ?? '').toLowerCase();
  const weekendTrading = marketGroup.includes('synthetic') || marketGroup.includes('crypto');
  const marketClosed = asset.exchange === 'DERIV' && isWeekend && !weekendTrading;
  const isBuy = signal?.direction === 'BUY';
  const isSell = signal?.direction === 'SELL';
  const aiScore = signal ? getAiPatternScore(aiModel, tf.granularity, signal.direction, signal.levels) : null;
  const gradeTone = confluenceCount === 10
    ? 'border-up/60 bg-up/15 text-up shadow-[0_0_22px_rgba(34,197,94,0.18)]'
    : confluenceCount !== undefined && confluenceCount >= 7
      ? 'border-accent/50 bg-accent/10 text-accent'
      : confluenceCount !== undefined && confluenceCount >= 5
        ? 'border-warn/40 bg-warn/10 text-warn'
        : 'border-line/20 bg-surface/[0.04] text-ink-2';

  return (
    <div role={signal ? 'group' : undefined} tabIndex={signal ? 0 : undefined} onClick={(event) => { if (signal && !(event.target as HTMLElement).closest('button')) setChartOpen(true); }} onKeyDown={(event) => { if (signal && !(event.target as HTMLElement).closest('button') && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); setChartOpen(true); } }} aria-label={signal ? `Open live ${asset.fullName} ${tf.label} ${signal.direction} signal chart` : undefined} className={`hud-panel flex min-w-0 flex-col gap-4 overflow-hidden rounded-2xl border bg-surface/[0.03] p-4 transition-all duration-300 hover:bg-surface/[0.05] sm:p-5 ${signal ? 'cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2' : ''} ${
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
          {signal && <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-accent/100">Tap anywhere to open live chart</p>}
        </div>
        {signal && (
          <span className={`max-w-full whitespace-normal break-words rounded-full border px-2.5 py-1 text-[11px] font-semibold leading-relaxed sm:px-3 sm:text-xs ${statusTone(signal.outcome.status)}`}>
            {STATUS_TEXT[signal.outcome.status]}
          </span>
        )}
      </div>

      {signal ? (
        <>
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
              <div className="min-w-0 break-words text-sm leading-relaxed text-ink-2">{directionExplanation(signal.direction)}</div>
            </div>
          </div>

          {confluenceCount !== undefined && (
            <div className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 px-4 py-3 ${gradeTone}`}>
              <div className="min-w-0 flex-1">
                <div className="break-words text-[10px] font-bold uppercase leading-relaxed tracking-[0.12em] opacity-80">10-timeframe signal grade</div>
                <div className="mt-0.5 text-xs opacity-80">{confluenceCount === 10 ? 'SUPER SIGNAL · All timeframes agree' : confluenceCount >= 7 ? 'Strong alignment' : confluenceCount >= 5 ? 'Moderate alignment' : 'Limited alignment'}</div>
              </div>
              <div className="text-3xl font-black tabular-nums">{confluenceCount}<span className="text-lg font-bold opacity-70">/10</span></div>
            </div>
          )}

          <div className="min-w-0 rounded-xl border border-line/10 bg-surface/[0.03] px-4 py-3">
            <div className="text-xs font-semibold uppercase tracking-wider text-ink-3">AI pattern score</div>
            {aiScore === null ? (
              <p className="mt-1 text-sm text-ink-2">AI is still learning from completed signals. No score yet.</p>
            ) : (
              <>
                <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <span className="text-2xl font-bold text-accent">{aiScore}/100</span>
                  <span className="text-xs text-ink-3">match with past results</span>
                </div>
                <p className="mt-1 text-xs text-ink-3">This is a pattern score, not a promise or a guaranteed chance of profit.</p>
              </>
            )}
          </div>

          <DeferredSignalChartSnapshot candles={tf.chartCandles ?? tf.candles} levels={signal.levels} signalEpoch={signal.signalEpoch} direction={signal.direction} timeframe={tf.label} granularity={tf.granularity} digits={asset.digits} assetName={asset.fullName} symbol={asset.symbol} anchorId={`signal-chart-${encodeURIComponent(asset.symbol)}-${tf.granularity}`} livePrice={price} />

          <div className="mt-1 space-y-3">
            <EntryTime epoch={signal.signalEpoch} direction={signal.direction} />
            <CurrentPrice price={price} entry={signal.levels.entry} direction={signal.direction} digits={asset.digits} />
            <SignalTradeCards signal={signal} digits={asset.digits} />
          </div>
          {signal.outcome.tp3Epoch != null && (
            <div className="flex items-center gap-2 rounded-xl border border-warn/30 bg-warn/10 px-4 py-3 text-sm font-semibold text-warn">
              <Target className="h-4 w-4 flex-shrink-0" />
              <span>TAKE PROFIT 3 reached at {formatDateTime(signal.outcome.tp3Epoch)}. This signal is complete.</span>
            </div>
          )}
        </>
      ) : unifiedOnly ? (
        <div className="space-y-3">
          <DeferredSignalChartSnapshot candles={tf.chartCandles?.length ? tf.chartCandles : tf.candles} timeframe={tf.label} granularity={tf.granularity} digits={asset.digits} assetName={asset.fullName} symbol={asset.symbol} anchorId={`signal-chart-${encodeURIComponent(asset.symbol)}-${tf.granularity}`} livePrice={price} />
          <p className="text-xs text-ink-3">This timeframe contributes to the single unified decision. It does not issue a separate dashboard trade instruction.</p>
        </div>
      ) : tf.granularity === 86400 && marketClosed ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line/15 px-4 py-8 text-center"><div className="text-base font-semibold text-ink-2">Market closed</div><div className="text-sm text-ink-3">This market is closed for the weekend. Signals will update when it reopens.</div></div>
      ) : tf.granularity === 86400 ? (
        <DailyCandlesEmptyState candles={tf.chartCandles?.length ? tf.chartCandles : tf.candles} assetName={asset.fullName} digits={asset.digits} loading={loading} livePrice={price} />
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line/15 px-4 py-8 text-center">
          {loading ? <Loader2 className="h-6 w-6 animate-spin text-ink-3" /> : <Minus className="h-6 w-6 text-ink-3" />}
          <div className="text-base font-semibold text-ink-2">{marketClosed ? 'Market closed' : loading ? 'Loading market data' : 'No new signal'}</div>
          <div className="text-sm text-ink-3">
            {marketClosed ? 'This market is closed for the weekend. Signals will update when it reopens.' : loading ? 'Waiting for recent price data.' : 'No crossover has closed yet.'}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-line/10 pt-3 text-xs leading-relaxed text-ink-2">
        <Clock className="h-3.5 w-3.5 flex-shrink-0 text-ink-3" />
        <span>Last update: {formatDateTime(tf.updatedEpoch)}</span>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-white/10 bg-[#0c1423] px-4 py-3 text-[10px] leading-relaxed text-slate-300"><span className="font-semibold text-cyan-200">NO CROSS SIGNAL</span><span>Market data remains active; BUY/SELL appears only after a confirmed candle-close crossover.</span></div>
      {chartOpen && signal && createPortal((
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
            <DeferredSignalChartSnapshot candles={tf.chartCandles ?? tf.candles} levels={signal.levels} signalEpoch={signal.signalEpoch} direction={signal.direction} timeframe={tf.label} granularity={tf.granularity} digits={asset.digits} assetName={asset.fullName} symbol={asset.symbol} anchorId={`signal-detail-chart-${encodeURIComponent(asset.symbol)}-${tf.granularity}`} livePrice={price} />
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

function SignalTradeCards({ signal, digits }: { signal: Signal; digits: number }) {
  const cards = [
    { label: 'ENTRY PRICE', value: signal.levels.entry, tone: 'border-sky-400/50 bg-sky-500/10 text-sky-200', valueTone: 'text-white' },
    { label: 'TAKE PROFIT 1', value: signal.levels.tp1, tone: 'border-emerald-400/50 bg-emerald-500/10 text-emerald-300', valueTone: 'text-emerald-200' },
    { label: 'TAKE PROFIT 2', value: signal.levels.tp2, tone: 'border-emerald-400/50 bg-emerald-500/10 text-emerald-300', valueTone: 'text-emerald-200' },
    { label: 'TAKE PROFIT 3', value: signal.levels.tp3, tone: 'border-emerald-400/50 bg-emerald-500/10 text-emerald-300', valueTone: 'text-emerald-200' },
    { label: 'STOP LOSS', value: signal.levels.stopLoss, tone: 'border-rose-400/50 bg-rose-500/10 text-rose-300', valueTone: 'text-rose-200' },
  ];
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5" aria-label="Signal trade levels">
      {cards.map((card) => (
        <div key={card.label} className={`min-w-0 rounded-xl border px-3 py-3 shadow-[inset_0_0_18px_rgba(255,255,255,.025)] ${card.tone}`}>
          <p className="text-[10px] font-bold uppercase tracking-[.12em] opacity-90">{card.label}</p>
          <p className={`mt-1 break-all font-mono text-lg font-extrabold tabular-nums sm:text-xl ${card.valueTone}`}>{card.value.toFixed(digits)}</p>
        </div>
      ))}
    </div>
  );
}

function DailyCandlesEmptyState({ candles, assetName, digits, loading, livePrice }: {
  candles: Candle[];
  assetName: string;
  digits: number;
  loading: boolean;
  livePrice?: number;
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
      timeframe="D1"
      granularity={86400}
      digits={digits}
      assetName={assetName}
      symbol=""
      anchorId={`daily-chart-${encodeURIComponent(assetName)}`}
      livePrice={livePrice}
    />
  );
}
