import { useEffect, useMemo, useState } from 'react';
import { Activity, ArrowDownRight, ArrowUpRight, BarChart3, CandlestickChart, Loader2, Search, Sparkles, TrendingDown, TrendingUp, RefreshCw } from 'lucide-react';
import { fetchCryptoMovers, fetchCurrentDayCryptoMovers, formatChange, formatCompactUsd, formatUsd, type CryptoMover } from '@/lib/cryptoMovers';
import { BinanceStream, fetchBinanceCandles } from '@/lib/binance';
import { computeTfState, isStale, mergeCandle, TIMEFRAMES, type Asset, type TfState } from '@/lib/sma';

type Props = {
  assets: Asset[];
  states: Record<string, Record<number, TfState>>;
  prices: Record<string, number>;
  selectedSymbols: string[];
  onSelectAsset: (symbol: string) => void;
  onOpenDashboard: (symbol: string, granularity?: number) => void;
  catalogueError?: string;
};

const ANALYSIS_TIMEFRAMES = TIMEFRAMES.filter((timeframe) => timeframe.granularity >= 300);

export function CryptoMovers({ assets, states, prices, selectedSymbols, onSelectAsset, onOpenDashboard, catalogueError }: Props) {
  const cryptoAssets = useMemo(() => assets.filter((asset) => asset.exchange === 'BINANCE'), [assets]);
  const [symbol, setSymbol] = useState('');
  const [timeframe, setTimeframe] = useState('H4');
  const [fallbackCandles, setFallbackCandles] = useState<import('@/lib/deriv').Candle[]>([]);
  const [fallbackLoading, setFallbackLoading] = useState(false);
  const [fallbackError, setFallbackError] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [dailyMovers, setDailyMovers] = useState<CryptoMover[]>([]);
  const [weeklyRows, setWeeklyRows] = useState<CryptoMover[]>([]);
  const [moverLoading, setMoverLoading] = useState(true);
  const [moverError, setMoverError] = useState<string | null>(null);
  const [moverUpdatedAt, setMoverUpdatedAt] = useState<string | null>(null);
  const [moverRefresh, setMoverRefresh] = useState(0);
  const [historyDate, setHistoryDate] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    const loadDaily = async () => {
      try {
        const result = await fetchCurrentDayCryptoMovers(moverRefresh > 0);
        if (!cancelled) { setDailyMovers(result.movers); setMoverUpdatedAt(result.updatedAt); setMoverError(null); }
      } catch (error) { if (!cancelled) setMoverError(error instanceof Error ? error.message : 'Daily crypto rankings are temporarily unavailable.'); }
      finally { if (!cancelled) setMoverLoading(false); }
    };
    void loadDaily();
    const timer = window.setInterval(loadDaily, 60_000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [moverRefresh]);
  useEffect(() => {
    let cancelled = false;
    setMoverLoading(true);
    fetchCryptoMovers(moverRefresh > 0).then((rows) => { if (!cancelled) setWeeklyRows(rows); })
      .catch((error: Error) => { if (!cancelled) setMoverError(error.message); })
      .finally(() => { if (!cancelled) setMoverLoading(false); });
    return () => { cancelled = true; };
  }, [moverRefresh]);
  const weeklyDates = useMemo(() => [...new Set(weeklyRows.map((row) => row.tradeDate))].sort(), [weeklyRows]);
  const activeHistoryDate = historyDate && weeklyDates.includes(historyDate) ? historyDate : weeklyDates[weeklyDates.length - 1] ?? null;
  const weeklyMovers = useMemo(() => {
    const bySymbol = new Map<string, CryptoMover[]>();
    for (const row of weeklyRows) { const list = bySymbol.get(row.symbol) ?? []; list.push(row); bySymbol.set(row.symbol, list); }
    return [...bySymbol.values()].map((rows) => {
      const ordered = [...rows].sort((a, b) => a.tradeDate.localeCompare(b.tradeDate));
      const first = ordered[0], last = ordered[ordered.length - 1];
      return { ...last, open: first.open, changePct: first.open > 0 ? (last.close - first.open) / first.open * 100 : 0, quoteVolume: rows.reduce((sum, row) => sum + row.quoteVolume, 0) };
    }).filter((row) => Number.isFinite(row.changePct)).sort((a, b) => b.changePct - a.changePct);
  }, [weeklyRows]);
  const selectedDayRows = useMemo(() => weeklyRows.filter((row) => row.tradeDate === activeHistoryDate), [weeklyRows, activeHistoryDate]);
  const dailyGainers = useMemo(() => [...dailyMovers].sort((a, b) => b.changePct - a.changePct).slice(0, 10), [dailyMovers]);
  const dailyLosers = useMemo(() => [...dailyMovers].sort((a, b) => a.changePct - b.changePct).slice(0, 10), [dailyMovers]);
  const weeklyGainers = useMemo(() => [...weeklyMovers].slice(0, 10), [weeklyMovers]);
  const weeklyLosers = useMemo(() => [...weeklyMovers].sort((a, b) => a.changePct - b.changePct).slice(0, 10), [weeklyMovers]);

  useEffect(() => {
    const activeCrypto = cryptoAssets.find((asset) => asset.symbol === selectedSymbols[0]);
    if (activeCrypto) setSymbol(activeCrypto.symbol);
    else if (!symbol && cryptoAssets.length) setSymbol(cryptoAssets[0].symbol);
  }, [cryptoAssets, selectedSymbols, symbol]);

  const asset = cryptoAssets.find((item) => item.symbol === symbol);
  const activeInSharedFeed = !!asset && selectedSymbols[0] === asset.symbol;
  const timeframeConfig = ANALYSIS_TIMEFRAMES.find((item) => item.label === timeframe) ?? ANALYSIS_TIMEFRAMES.find((item) => item.label === 'H4')!;
  const sharedState = activeInSharedFeed ? states[symbol]?.[timeframeConfig.granularity] : undefined;
  const state = sharedState?.candles.length ? sharedState : fallbackCandles.length
    ? computeTfState(timeframeConfig, fallbackCandles, Math.floor(Date.now() / 1000))
    : sharedState;
  const price = activeInSharedFeed ? prices[symbol] ?? state?.lastClose ?? null : null;
  const fresh = !!state && !isStale(state, Math.floor(Date.now() / 1000)) && state.lastClose != null && state.currentSma != null;
  const signal = fresh ? state?.latestSignal : null;
  const candles = state?.candles ?? [];
  const recent = candles.slice(-20);
  const support = recent.length ? Math.min(...recent.map((candle) => candle.low)) : null;
  const resistance = recent.length ? Math.max(...recent.map((candle) => candle.high)) : null;
  const momentumCandles = candles.slice(-6);
  const momentum = momentumCandles.length >= 2
    ? ((momentumCandles[momentumCandles.length - 1].close - momentumCandles[0].close) / momentumCandles[0].close) * 100
    : null;
  const digits = asset?.digits ?? 4;
  const fmt = (value: number | null | undefined) => value == null || !Number.isFinite(value)
    ? '—'
    : value.toLocaleString(undefined, { minimumFractionDigits: Math.min(digits, 2), maximumFractionDigits: digits });
  const filteredAssets = useMemo(() => {
    const term = query.trim().toLowerCase();
    return cryptoAssets.filter((item) => !term || `${item.name} ${item.symbol} ${item.fullName}`.toLowerCase().includes(term));
  }, [cryptoAssets, query]);

  // If the shared dashboard feed has not hydrated this selected crypto yet,
  // load its history directly through the same market-data adapter and calculate
  // with the exact same computeTfState engine. Stop the fallback as soon as the
  // shared state has confirmed candles, so the page never maintains a second
  // signal implementation.
  useEffect(() => {
    if (!asset || !activeInSharedFeed || (sharedState?.candles.length ?? 0) > 0) {
      setFallbackCandles([]);
      setFallbackLoading(false);
      setFallbackError(null);
      return;
    }
    let cancelled = false;
    const stream = new BinanceStream();
    setFallbackCandles([]);
    setFallbackLoading(true);
    setFallbackError(null);
    void fetchBinanceCandles(asset.symbol, timeframeConfig, 500)
      .then((rows) => {
        if (cancelled) return;
        setFallbackCandles(rows);
        stream.start([asset.symbol], [timeframeConfig], (_granularity, candle) => {
          if (!cancelled) setFallbackCandles((previous) => mergeCandle(previous, candle));
        });
      })
      .catch((error: Error) => {
        if (!cancelled) setFallbackError(error.message || 'Historical crypto candles are temporarily unavailable.');
      })
      .finally(() => { if (!cancelled) setFallbackLoading(false); });
    return () => { cancelled = true; stream.stop(); };
  }, [asset?.symbol, activeInSharedFeed, sharedState?.candles.length, timeframeConfig]);

  const chooseAsset = (nextSymbol: string) => {
    setSymbol(nextSymbol);
    if (selectedSymbols[0] !== nextSymbol) onSelectAsset(nextSymbol);
  };

  return (
    <main className="mt-8 space-y-6">
      <section className="relative overflow-hidden rounded-3xl border border-accent/30 bg-gradient-to-br from-[#10243b] via-[#0a1424] to-[#080e19] p-5 shadow-[0_24px_80px_rgba(0,0,0,.28)] sm:p-7">
        <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-accent/15 blur-3xl" />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.24em] text-accent"><Sparkles className="h-4 w-4" /> SuperTech Crypto Intelligence</p>
            <h1 className="mt-2 text-3xl font-black tracking-tight text-white sm:text-4xl">Crypto Analysis</h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-300">One shared market engine. Select a coin for technical analysis, then open its live chart and signals in your main dashboard.</p>
          </div>
          <div className="grid w-full gap-2 sm:grid-cols-[minmax(0,1fr)_130px] lg:w-[430px]">
            <label className="text-xs font-semibold text-slate-300">Cryptocurrency
              <select value={symbol} onChange={(event) => chooseAsset(event.target.value)} className="mt-1.5 h-12 w-full rounded-xl border border-white/15 bg-[#0a1424] px-3 text-sm text-white outline-none focus:border-accent">
                {cryptoAssets.map((item) => <option key={item.symbol} value={item.symbol}>{item.name} · {item.symbol}</option>)}
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-300">Timeframe
              <select value={timeframe} onChange={(event) => setTimeframe(event.target.value)} className="mt-1.5 h-12 w-full rounded-xl border border-white/15 bg-[#0a1424] px-3 text-sm text-white outline-none focus:border-accent">
                {ANALYSIS_TIMEFRAMES.map((item) => <option key={item.label} value={item.label}>{item.label}</option>)}
              </select>
            </label>
          </div>
        </div>
        <div className="relative mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Metric label="Live price" value={price == null ? '—' : fmt(price)} />
          <Metric label="Market bias" value={!fresh || !state ? 'Building' : state.lastClose! > state.currentSma! ? 'Bullish' : state.lastClose! < state.currentSma! ? 'Bearish' : 'Neutral'} />
          <Metric label="Momentum · 6 candles" value={momentum == null ? '—' : `${momentum >= 0 ? '+' : ''}${momentum.toFixed(2)}%`} />
          <Metric label="Signal" value={signal?.direction ?? 'No fresh signal'} />
        </div>
      </section>

      <section className="space-y-5 rounded-3xl border border-accent/25 bg-surface/[.025] p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-[.2em] text-accent">Always-on market rankings</p><h2 className="mt-1 text-xl font-bold text-ink">Top crypto gainers &amp; losers</h2><p className="mt-1 text-xs text-ink-3">Daily rankings refresh every minute. Seven-day rankings compare the first and latest available completed daily candles.</p></div><div className="flex items-center gap-3"><span className="text-[10px] text-ink-3">{moverUpdatedAt ? 'Updated ' + new Date(moverUpdatedAt).toLocaleTimeString() : moverLoading ? 'Loading market data…' : 'Waiting for update'}</span><button type="button" onClick={() => setMoverRefresh((value) => value + 1)} aria-label="Refresh crypto rankings" className="rounded-xl border border-line/15 p-2 text-ink-2 hover:text-accent"><RefreshCw className={moverLoading ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} /></button></div></div>
        {moverError && <p className="text-xs text-down">Some rankings could not refresh: {moverError}</p>}
        <div><p className="mb-3 text-xs font-bold uppercase tracking-wider text-ink-2">Daily · latest 24 hours</p>{dailyMovers.length ? <div className="grid gap-4 lg:grid-cols-2"><MoverLeaderboard title="Daily top gainers" tone="up" movers={dailyGainers} onSelect={chooseAsset} /><MoverLeaderboard title="Daily top losers" tone="down" movers={dailyLosers} onSelect={chooseAsset} /></div> : <p className="rounded-xl border border-line/10 p-4 text-sm text-ink-2">{moverLoading ? 'Loading daily rankings…' : 'Daily rankings are temporarily unavailable.'}</p>}</div>
        <div className="border-t border-line/10 pt-5"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-bold uppercase tracking-wider text-ink-2">Last 7 days · completed daily candles</p><span className="text-[10px] text-ink-3">{weeklyDates.length}/7 daily snapshots</span></div>{weeklyMovers.length ? <div className="grid gap-4 lg:grid-cols-2"><MoverLeaderboard title="7-day top gainers" tone="up" movers={weeklyGainers} onSelect={chooseAsset} /><MoverLeaderboard title="7-day top losers" tone="down" movers={weeklyLosers} onSelect={chooseAsset} /></div> : <p className="rounded-xl border border-line/10 p-4 text-sm text-ink-2">{moverLoading ? 'Loading seven-day rankings…' : 'Seven-day rankings are temporarily unavailable.'}</p>}{weeklyDates.length > 0 && <div className="mt-4 flex flex-wrap gap-2"><span className="self-center text-[10px] text-ink-3">Daily snapshots:</span>{weeklyDates.map((date) => <button key={date} type="button" onClick={() => setHistoryDate(date)} className={date === activeHistoryDate ? 'rounded-full border border-accent/40 bg-accent/10 px-3 py-1 text-[10px] text-accent' : 'rounded-full border border-line/10 px-3 py-1 text-[10px] text-ink-3'}>{date}</button>)}</div>}{selectedDayRows.length > 0 && <p className="mt-2 text-[10px] text-ink-3">Selected snapshot {activeHistoryDate}: {selectedDayRows.length} markets captured. The seven-day leaderboard above aggregates available daily candles.</p>}</div>
      </section>

      {cryptoAssets.length === 0 && (
        <section role={catalogueError ? "alert" : "status"} className={catalogueError ? "rounded-2xl border border-down/25 bg-down/[.06] p-5 text-sm text-ink-2" : "rounded-2xl border border-line/15 bg-surface/[.04] p-5 text-sm text-ink-2"}>
          {catalogueError ? <><p className="font-semibold text-down">Binance market catalogue unavailable</p><p className="mt-2 break-words text-xs">{catalogueError}</p><button type="button" onClick={() => window.location.reload()} className="mt-3 rounded-lg border border-line/20 px-3 py-2 text-xs font-semibold text-ink hover:border-accent">Retry connection</button></> : <><Loader2 className="mr-2 inline h-4 w-4 animate-spin text-accent" /> Connecting to the shared Binance market catalogue…</>}
        </section>
      )}

      {asset && !activeInSharedFeed && (
        <section className="flex flex-col gap-3 rounded-2xl border border-accent/25 bg-accent/[.05] p-5 sm:flex-row sm:items-center sm:justify-between">
          <div><p className="font-semibold text-ink">Load {asset.name} into shared analysis</p><p className="mt-1 text-xs text-ink-2">This selects the coin in the existing SuperTech market feed. No separate crypto candle or signal engine is started.</p></div>
          <button type="button" onClick={() => onSelectAsset(asset.symbol)} className="rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-white transition hover:brightness-110">Analyze {asset.name}</button>
        </section>
      )}

      {asset && activeInSharedFeed && !state?.candles.length && (fallbackLoading || !fallbackError) && (
        <section role="status" className="rounded-2xl border border-line/15 bg-surface/[.04] p-5 text-sm text-ink-2">
          <Loader2 className="mr-2 inline h-4 w-4 animate-spin text-accent" /> Loading {asset.name} {timeframe} history for the shared analysis engine…
        </section>
      )}
      {asset && activeInSharedFeed && fallbackError && !state?.candles.length && (
        <section role="alert" className="rounded-2xl border border-amber-400/25 bg-amber-400/[.06] p-5 text-sm text-amber-200">{fallbackError}</section>
      )}

      {asset && activeInSharedFeed && state && state.candles.length > 0 && (
        <>
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard label="SMA 20" value={fmt(state.currentSma)} note="Shared dashboard calculation" />
            <MetricCard label="Bollinger upper" value={fmt(state.bbHigh)} note="Shared indicator state" />
            <MetricCard label="Support · 20 candles" value={fmt(support)} note="Recent confirmed lows" />
            <MetricCard label="Resistance · 20 candles" value={fmt(resistance)} note="Recent confirmed highs" />
          </section>

          <section className="rounded-3xl border border-line/15 bg-surface/[.04] p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><p className="text-[10px] font-bold uppercase tracking-[.2em] text-accent">Shared signal intelligence</p><h2 className="mt-1 text-xl font-bold text-ink">{asset.name} · {timeframe}</h2></div>
              <span className={fresh ? 'rounded-full border border-up/25 bg-up/10 px-3 py-1 text-xs font-semibold text-up' : 'rounded-full border border-amber-400/25 bg-amber-400/10 px-3 py-1 text-xs font-semibold text-amber-300'}>{fresh ? 'Fresh analysis' : 'Waiting for fresh candles'}</span>
            </div>
            {signal ? (
              <div className="mt-5 rounded-2xl border border-accent/25 bg-accent/[.045] p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    {signal.direction === 'BUY' ? <ArrowUpRight className="h-6 w-6 text-up" /> : <ArrowDownRight className="h-6 w-6 text-down" />}
                    <span className={signal.direction === 'BUY' ? 'text-2xl font-black text-up' : 'text-2xl font-black text-down'}>{signal.direction}</span>
                    <span className="text-xs text-ink-3">Existing SuperTech signal · {signal.outcome.status}</span>
                  </div>
                  <button type="button" onClick={() => onOpenDashboard(asset.symbol, timeframeConfig.granularity)} className="rounded-xl bg-accent px-4 py-2.5 text-xs font-bold text-white transition hover:brightness-110">Open signal on dashboard <CandlestickChart className="ml-1 inline h-4 w-4" /></button>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
                  <Level label="Entry" value={fmt(signal.levels.entry)} />
                  <Level label="Stop loss" value={fmt(signal.levels.stopLoss)} />
                  <Level label="TP1" value={fmt(signal.levels.tp1)} />
                  <Level label="TP2" value={fmt(signal.levels.tp2)} />
                  <Level label="TP3" value={fmt(signal.levels.tp3)} />
                </div>
              </div>
            ) : (
              <div className="mt-5 rounded-2xl border border-line/10 bg-surface/[.025] p-4">
                <p className="text-sm font-semibold text-ink">No fresh {timeframe} signal is active.</p>
                <p className="mt-1 text-xs leading-relaxed text-ink-2">The page will not invent or calculate a separate crypto signal. Open the dashboard to inspect the shared chart, indicators and timeframe history.</p>
                <button type="button" onClick={() => onOpenDashboard(asset.symbol, timeframeConfig.granularity)} className="mt-3 rounded-xl border border-accent/30 bg-accent/[.08] px-4 py-2.5 text-xs font-bold text-accent transition hover:bg-accent/[.14]">Open {asset.name} chart <CandlestickChart className="ml-1 inline h-4 w-4" /></button>
              </div>
            )}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-ink-3">
              <span className="flex items-center gap-1.5"><Activity className="h-3.5 w-3.5" /> {state.candles.length.toLocaleString()} confirmed candles · shared analysis</span>
              <button type="button" onClick={() => onOpenDashboard(asset.symbol, timeframeConfig.granularity)} className="inline-flex items-center gap-1 font-semibold text-accent hover:underline">Open full chart <BarChart3 className="h-3.5 w-3.5" /></button>
            </div>
          </section>
        </>
      )}

      <section className="rounded-2xl border border-line/15 bg-surface/[.03] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-sm font-bold text-ink">Explore crypto assets</h2><p className="mt-1 text-xs text-ink-3">Selecting a coin switches the shared feed. Charts and signal details always open in Dashboard.</p></div><span className="text-[10px] text-ink-3">{cryptoAssets.length} Binance Spot markets</span></div>
        <label className="mb-3 flex items-center gap-2 rounded-xl border border-line/10 bg-surface/[.035] px-3 py-2"><Search className="h-4 w-4 text-ink-3" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search coins or trading pairs" className="w-full bg-transparent text-sm text-ink outline-none placeholder:text-ink-3" /></label>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {filteredAssets.slice(0, 16).map((item) => (
            <button key={item.symbol} type="button" onClick={() => chooseAsset(item.symbol)} className={item.symbol === symbol ? 'flex items-center justify-between rounded-xl border border-accent/35 bg-accent/[.08] px-3 py-2.5 text-left' : 'flex items-center justify-between rounded-xl border border-line/10 bg-surface/[.025] px-3 py-2.5 text-left transition hover:border-accent/25'}>
              <span><span className="block text-sm font-semibold text-ink">{item.name}</span><span className="block text-[10px] text-ink-3">{item.symbol}</span></span>
              {item.symbol === symbol ? <Sparkles className="h-4 w-4 text-accent" /> : <CandlestickChart className="h-4 w-4 text-ink-3" />}
            </button>
          ))}
        </div>
      </section>
      <p className="text-[11px] leading-relaxed text-ink-3">Market analysis and signal levels are informational, not guarantees. Crypto charts and signal records are maintained by the main SuperTech AI dashboard engine.</p>
    </main>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="rounded-2xl border border-white/10 bg-white/[.045] p-3"><p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">{label}</p><p className="mt-1 break-words text-lg font-bold text-white">{value}</p></div>;
}

function MetricCard({ label, value, note }: { label: string; value: string; note: string }) {
  return <div className="rounded-2xl border border-line/15 bg-surface/[.04] p-4"><p className="text-xs text-ink-3">{label}</p><p className="mt-1 break-all text-lg font-bold tabular-nums text-ink">{value}</p><p className="mt-1 text-[10px] text-ink-3">{note}</p></div>;
}

function Level({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl border border-line/10 bg-surface/[.035] p-3"><p className="text-[10px] font-semibold uppercase tracking-wider text-ink-3">{label}</p><p className="mt-1 break-all text-sm font-bold tabular-nums text-ink">{value}</p></div>;
}

function MoverLeaderboard({ title, tone, movers, onSelect }: { title: string; tone: 'up' | 'down'; movers: CryptoMover[]; onSelect: (symbol: string) => void }) {
  const Icon = tone === 'up' ? TrendingUp : TrendingDown;
  return <div className="rounded-2xl border border-line/10 bg-surface/[.035] p-4"><div className="mb-3 flex items-center gap-2"><Icon className={tone === 'up' ? 'h-4 w-4 text-up' : 'h-4 w-4 text-down'} /><h3 className="text-sm font-bold text-ink">{title}</h3></div><ul className="divide-y divide-line/10">{movers.map((mover, index) => <li key={mover.symbol}><button type="button" onClick={() => onSelect(mover.symbol)} className="flex w-full items-center justify-between gap-3 py-2.5 text-left hover:bg-surface/[.04]"><span className="flex min-w-0 items-center gap-2"><span className="w-4 text-[10px] text-ink-3">{index + 1}</span><span className="truncate text-xs font-bold text-ink">{mover.base}/USDT</span><span className="hidden text-[10px] text-ink-3 sm:inline">{formatCompactUsd(mover.quoteVolume)} vol.</span></span><span className="text-right"><span className="block text-[10px] text-ink-3">{formatUsd(mover.close)}</span><span className={tone === 'up' ? 'text-xs font-bold tabular-nums text-up' : 'text-xs font-bold tabular-nums text-down'}>{formatChange(mover.changePct)}</span></span></button></li>)}</ul></div>;
}
