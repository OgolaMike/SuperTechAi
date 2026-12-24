import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { SignalCard } from '@/components/SignalCard';
import { SignalChartSnapshot } from '@/components/SignalChartSnapshot';
import type { SignalLearningModel } from '@/lib/aiLearning';
import { BinanceStream, fetchBinanceCandles } from '@/lib/binance';
import type { Candle } from '@/lib/deriv';
import { computeTfState, mergeCandle, OFFICIAL_TIMEFRAMES, type TfState, type Timeframe } from '@/lib/sma';
import { STRATEGY_PERIOD, formatPrice } from '@/lib/sma';

type Props = {
  symbol: string;
  name: string;
  changePct: number;
  close: number;
  isMonitored: boolean;
  canMonitor: boolean;
  onMonitor: () => void;
  aiModel: SignalLearningModel;
  showMonitorControls?: boolean;
};

function describeMarket(state: TfState) {
  const price = state.lastClose;
  const sma = state.currentSma;
  const deviation = state.stdDev;
  if (price == null || sma == null || deviation == null || state.candles.length < STRATEGY_PERIOD) {
    return {
      bias: 'Building analysis',
      detail: 'More confirmed candles are needed before the market structure can be assessed.',
      momentum: 'Not enough data',
      band: 'Not available',
      volatility: 'Not available',
      structure: 'Waiting for candle history',
    };
  }
  const recent = state.candles.slice(-6);
  const first = recent[0]?.close ?? price;
  const momentumPct = first !== 0 ? ((price - first) / first) * 100 : 0;
  const upper = sma + deviation * 2.5;
  const lower = sma - deviation * 2.5;
  const bias = price > sma ? 'Bullish bias' : price < sma ? 'Bearish bias' : 'Neutral bias';
  const band = price >= upper ? 'At / above upper band' : price <= lower ? 'At / below lower band' : 'Inside Bollinger Bands';
  const volatilityPct = price !== 0 ? (deviation * 2.5 / price) * 100 : 0;
  const structureCandles = state.candles.slice(-STRATEGY_PERIOD);
  const support = Math.min(...structureCandles.map((candle) => candle.low));
  const resistance = Math.max(...structureCandles.map((candle) => candle.high));
  const momentum = momentumPct > 0.15 ? `Positive · +${momentumPct.toFixed(2)}% over 6 candles`
    : momentumPct < -0.15 ? `Negative · ${momentumPct.toFixed(2)}% over 6 candles`
    : `Flat · ${momentumPct.toFixed(2)}% over 6 candles`;
  return {
    bias,
    detail: price > sma
      ? 'Price is trading above its 360-period average. Watch for sustained closes and pullbacks before treating the move as a confirmed entry.'
      : price < sma
      ? 'Price is trading below its 360-period average. Watch for sustained closes and rebounds before treating the move as a confirmed entry.'
      : 'Price is close to its 360-period average; direction is not yet established.',
    momentum,
    band,
    volatility: `${volatilityPct.toFixed(2)}% band distance from the mean`,
    structure: `360-candle support ${formatPrice(support, 6)} · resistance ${formatPrice(resistance, 6)}`,
  };
}

export function CryptoMoverAnalysis({ symbol, name, changePct, close, isMonitored, canMonitor, onMonitor, aiModel, showMonitorControls = true }: Props) {
  const [timeframe, setTimeframe] = useState<Timeframe>(OFFICIAL_TIMEFRAMES.find((item) => item.label === 'M30') ?? OFFICIAL_TIMEFRAMES[2]);
  const [candles, setCandles] = useState<Candle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    const stream = new BinanceStream();
    fetchBinanceCandles(symbol, timeframe, 500)
      .then((rows) => {
        if (cancelled) return;
        setCandles(rows);
        stream.start([symbol], [timeframe], (_granularity, candle) => {
          if (!cancelled) setCandles((previous) => mergeCandle(previous, candle));
        });
      })
      .catch((reason: Error) => {
        if (!cancelled) {
          setCandles([]);
          setError(reason.message || 'Market candles are temporarily unavailable.');
          // Keep the live stream available even if the REST history endpoint is temporarily unavailable.
          stream.start([symbol], [timeframe], (_granularity, candle) => {
            if (!cancelled) setCandles((previous) => mergeCandle(previous, candle));
          });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; stream.stop(); };
  }, [symbol, timeframe]);

  const state = useMemo(() => computeTfState(timeframe, candles, Math.floor(Date.now() / 1000)), [timeframe, candles]);
  const analysis = useMemo(() => describeMarket(state), [state]);
  const rateOfChange = useMemo(() => {
    const closes = state.candles.map((candle) => candle.close);
    const latest = closes[closes.length - 1];
    if (latest == null || latest === 0) return null;
    const calculate = (periods: number) => {
      const previous = closes[closes.length - (periods + 1)];
      return previous == null || previous === 0 ? null : ((latest - previous) / previous) * 100;
    };
    return { one: calculate(1), three: calculate(3), six: calculate(6), twelve: calculate(12) };
  }, [state.candles]);
  const chartCandles = state.chartCandles.length ? state.chartCandles : state.candles;

  return (
    <section className="mt-5 overflow-hidden rounded-2xl border border-line/10 bg-surface/[0.03]">
      <div className="flex flex-col gap-3 border-b border-line/10 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-ink">{name}/USDT market analysis</h3>
            <span className="rounded-md bg-accent/10 px-2 py-1 text-[10px] font-semibold text-accent">BINANCE SPOT</span>
          </div>
          <p className="mt-1 text-xs text-ink-3">24-hour move {changePct >= 0 ? '+' : ''}{changePct.toFixed(2)}% · Latest daily snapshot close {formatPrice(close, 6)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-xs text-ink-2">
            <span>Timeframe</span>
            <select value={timeframe.granularity} onChange={(event) => {
              const next = OFFICIAL_TIMEFRAMES.find((item) => item.granularity === Number(event.target.value));
              if (next) setTimeframe(next);
            }} className="rounded-lg border border-line/15 bg-canvas px-3 py-2 text-ink">
              {OFFICIAL_TIMEFRAMES.map((item) => <option key={item.granularity} value={item.granularity}>{item.label}</option>)}
            </select>
          </label>
          {showMonitorControls && (isMonitored ? (
            <span className="rounded-lg border border-up/30 bg-up/10 px-3 py-2 text-xs font-semibold text-up">In monitored assets</span>
          ) : (
            <button type="button" onClick={onMonitor} disabled={!canMonitor}
              className="rounded-lg border border-accent/30 bg-accent/10 px-3 py-2 text-xs font-semibold text-accent disabled:cursor-not-allowed disabled:opacity-50">
              {canMonitor ? 'Add to alert monitoring' : 'Alert monitoring full'}
            </button>
          ))}
        </div>
        {showMonitorControls && !isMonitored && !canMonitor && (
          <p className="px-4 pb-3 text-xs text-ink-3">Your alert-monitoring list is full. This only limits configured alerts; the chart and market analysis remain available for this pair.</p>
        )}
        {showMonitorControls && isMonitored && (
          <p className="px-4 pb-3 text-xs text-ink-3">This pair is monitored for your configured signal and pending-order alerts.</p>
        )}
      </div>

      {loading ? (
        <div className="flex items-center gap-3 p-8 text-sm text-ink-2"><Loader2 className="h-4 w-4 animate-spin text-accent" />Loading {timeframe.label} chart and analysis…</div>
      ) : error && candles.length === 0 ? (
        <div className="flex items-center gap-2 p-5 text-sm text-down"><AlertTriangle className="h-4 w-4" />{error}</div>
      ) : (
        <>
          {error && <div className="mx-4 mt-4 flex items-center gap-2 rounded-lg border border-amber-400/20 bg-amber-400/5 p-3 text-xs text-amber-300"><AlertTriangle className="h-4 w-4 shrink-0" />Historical candle service is retrying. Showing any available live candle data.</div>}
          <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
            <div className="rounded-xl border border-line/10 p-3">
              <p className="text-[10px] uppercase tracking-wider text-ink-3">Market bias</p>
              <p className="mt-1 text-sm font-semibold text-ink">{analysis.bias}</p>
              <p className="mt-1 text-xs leading-relaxed text-ink-2">{analysis.detail}</p>
            </div>
            <div className="rounded-xl border border-line/10 p-3">
              <p className="text-[10px] uppercase tracking-wider text-ink-3">Momentum</p>
              <p className="mt-1 text-sm font-semibold text-ink">{analysis.momentum}</p>
            </div>
            <div className="rounded-xl border border-line/10 p-3">
              <p className="text-[10px] uppercase tracking-wider text-ink-3">Rate of change (ROC)</p>
              <p className="mt-1 text-sm font-semibold text-ink">{rateOfChange?.six == null ? 'Building data' : `${rateOfChange.six >= 0 ? '+' : ''}${rateOfChange.six.toFixed(3)}%`}</p>
              <p className="mt-1 text-xs leading-relaxed text-ink-2">1 candle: {rateOfChange?.one == null ? '—' : `${rateOfChange.one >= 0 ? '+' : ''}${rateOfChange.one.toFixed(3)}%`} · 3: {rateOfChange?.three == null ? '—' : `${rateOfChange.three >= 0 ? '+' : ''}${rateOfChange.three.toFixed(3)}%`} · 12: {rateOfChange?.twelve == null ? '—' : `${rateOfChange.twelve >= 0 ? '+' : ''}${rateOfChange.twelve.toFixed(3)}%`}</p>
            </div>
            <div className="rounded-xl border border-line/10 p-3">
              <p className="text-[10px] uppercase tracking-wider text-ink-3">Bollinger position</p>
              <p className="mt-1 text-sm font-semibold text-ink">{analysis.band}</p>
            </div>
            <div className="rounded-xl border border-line/10 p-3">
              <p className="text-[10px] uppercase tracking-wider text-ink-3">Volatility</p>
              <p className="mt-1 text-sm font-semibold text-ink">{analysis.volatility}</p>
            </div>
            <div className="rounded-xl border border-line/10 p-3">
              <p className="text-[10px] uppercase tracking-wider text-ink-3">Market structure</p>
              <p className="mt-1 text-xs font-semibold leading-relaxed text-ink">{analysis.structure}</p>
            </div>
          </div>

          <div className="mx-4 mb-4 overflow-hidden rounded-2xl border border-white/15 bg-[#080d18] p-1 shadow-[0_18px_55px_-28px_rgba(0,0,0,.9)] sm:p-2">
            <SignalChartSnapshot
              candles={chartCandles}
              timeframe={timeframe.label}
              granularity={timeframe.granularity}
              digits={6}
              assetName={name}
              symbol={symbol}
              anchorId={`crypto-market-chart-${encodeURIComponent(symbol)}-${timeframe.granularity}`}
              livePrice={state.lastClose ?? close}
            />
          </div>

          <div className="border-t border-line/10 p-4">
            <SignalCard
              asset={{ symbol, name, fullName: name, digits: 6, exchange: 'BINANCE' }}
              tf={state}
              loaded={!loading && state.candles.length > 0}
              price={state.lastClose ?? close}
              aiModel={aiModel}
              showChart={false}
            />
          </div>
        </>
      )}
    </section>
  );
}
