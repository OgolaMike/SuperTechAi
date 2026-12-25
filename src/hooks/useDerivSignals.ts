import { useCallback, useEffect, useRef, useState } from 'react';
import { DerivClient, type Candle, type ConnectionStatus, type DerivSymbol, type PriceTick } from '@/lib/deriv';
import { evaluateOutcome, type Signal } from '@/lib/signals';
import { BinanceStream, BinanceTradeStream, fetchBinanceCandles, fetchBinanceRecentTrades, loadBinanceAssets } from '@/lib/binance';
import {
  TIMEFRAMES,
  ULTRA_FAST_CHART_TIMEFRAMES,
  CHART_ONLY_TIMEFRAMES,
  NATIVE_TIMEFRAME_GRANULARITIES,
  aggregateHourlyCandles,
  aggregateDailyCandles,
  aggregateCalendarMonthCandles,
  computeTfState,
  evaluateLiveCrossover,
  emptyTfState,
  mergeCandle,
  type Asset,
  type TfState,
  type Timeframe,
} from '@/lib/sma';

const LIVE_TIMEFRAMES = [...TIMEFRAMES, ...ULTRA_FAST_CHART_TIMEFRAMES.filter((timeframe) => !TIMEFRAMES.some((item) => item.granularity === timeframe.granularity))];
const NATIVE_TIMEFRAMES = TIMEFRAMES.filter((timeframe) => NATIVE_TIMEFRAME_GRANULARITIES.has(timeframe.granularity));
const SYNTHETIC_TIMEFRAMES = TIMEFRAMES.filter((timeframe) => timeframe.granularity >= 7200 && timeframe.granularity < 604800 && !NATIVE_TIMEFRAME_GRANULARITIES.has(timeframe.granularity));
const M30_GRANULARITY = 1800;
const HOURLY_GRANULARITY = 3600;
const DAILY_GRANULARITY = 86400;
const WEEKLY_GRANULARITY = 604800;
const MONTHLY_TIMEFRAMES = TIMEFRAMES.filter((timeframe) => ['1M', '3M', '6M', '12M'].includes(timeframe.label));
const ALL_ASSET_M30_HISTORY = 1440;
// Coalesce live updates at roughly one frame on common 60 Hz displays.
// This reduces the previous 50 ms batching ceiling while avoiding per-tick React renders.
const LIVE_PRICE_FLUSH_MS = 16;
const LIVE_CHART_FLUSH_MS = 16;

export type TimeframeStates = Record<number, TfState>;

export type StatusInfo = {
  status: ConnectionStatus;
  detail?: string;
};

export type DashboardData = {
  assets: Asset[];
  states: Record<string, TimeframeStates>;
  status: StatusInfo;
  lastTick: number | null;
  prices: Record<string, number>;
  loaded: boolean;
  binanceError: string | null;
  retryBinance: () => void;
};

function emptyTimeframes(): TimeframeStates {
  return Object.fromEntries(
    TIMEFRAMES.map((timeframe) => [timeframe.granularity, emptyTfState(timeframe)]),
  ) as TimeframeStates;
}

function toAsset(symbol: DerivSymbol): Asset {
  return {
    symbol: symbol.symbol,
    name: symbol.displayName,
    fullName: symbol.displayName,
    digits: symbol.digits,
    exchange: 'DERIV',
    market: symbol.market,
  };
}

function timeframeFor(granularity: number): Timeframe | undefined {
  return TIMEFRAMES.find((timeframe) => timeframe.granularity === granularity)
    ?? ULTRA_FAST_CHART_TIMEFRAMES.find((timeframe) => timeframe.granularity === granularity);
}

function latestConfirmedEpoch(candles: Candle[], granularity: number, nowEpoch: number): number | null {
  for (let index = candles.length - 1; index >= 0; index -= 1) {
    if (candles[index].epoch + granularity <= nowEpoch) return candles[index].epoch;
  }
  return null;
}

function aggregatePriceTicks(ticks: PriceTick[], granularity: number, symbol: string): Candle[] {
  const buckets = new Map<number, Candle>();
  for (const tick of [...ticks].sort((a, b) => a.epoch - b.epoch)) {
    const epoch = Math.floor(tick.epoch / granularity) * granularity;
    const existing = buckets.get(epoch);
    buckets.set(epoch, existing
      ? { ...existing, high: Math.max(existing.high, tick.price), low: Math.min(existing.low, tick.price), close: tick.price }
      : { epoch, open: tick.price, high: tick.price, low: tick.price, close: tick.price, symbol });
  }
  return [...buckets.values()].slice(-1500);
}

async function runTasksInBatches(tasks: Array<() => Promise<void>>, batchSize = 8): Promise<void> {
  for (let index = 0; index < tasks.length; index += batchSize) {
    await Promise.all(tasks.slice(index, index + batchSize).map((task) => task().catch(() => undefined)));
  }
}

export function useDerivSignals(selectedSymbols: string[]): DashboardData {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [states, setStates] = useState<Record<string, TimeframeStates>>({});
  const [status, setStatus] = useState<StatusInfo>({ status: 'closed' });
  const [lastTick, setLastTick] = useState<number | null>(null);
  const [prices, setPrices] = useState<Record<string, number>>({});
  const [loaded, setLoaded] = useState(false);
  const [binanceError, setBinanceError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const retryBinance = useCallback(() => {
    setBinanceError(null);
    setLoaded(false);
    setRetryNonce((value) => value + 1);
  }, []);
  const candlesRef = useRef<Record<string, Record<number, Candle[]>>>({});
  const computedConfirmedRef = useRef<Record<string, number>>({});
  const liveCrossRef = useRef<Record<string, { gap: number; price: number; bucketEpoch: number }>>({});
  const pendingPricesRef = useRef<Record<string, number>>({});
  const pendingLastTickRef = useRef<number | null>(null);
  const priceFlushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chartFlushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const secondChartFlushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingSecondChartUpdatesRef = useRef<Record<string, Record<number, Candle[]>>>({});
  const pendingChartUpdatesRef = useRef<Record<string, Record<number, Candle[]>>>({});
  const activeSymbolsKey = selectedSymbols.join('|');
  const selectedRef = useRef(selectedSymbols);
  const watchedRef = useRef<Set<string>>(new Set(selectedSymbols));
  selectedRef.current = selectedSymbols;

  const recompute = useCallback((symbol: string, granularity: number) => {
    const timeframe = timeframeFor(granularity);
    if (!timeframe) return;
    const nowEpoch = Math.floor(Date.now() / 1000);
    const candles = candlesRef.current[symbol]?.[granularity] ?? [];
    const computed = computeTfState(timeframe, candles, nowEpoch);
    setStates((previous) => {
      const existing = previous[symbol]?.[granularity];
      const byCandleAndDirection = new Map<string, Signal>();
      // Preserve an already-issued live entry (and its exact tick price/time)
      // when the forming candle later closes and historical analysis reruns.
      for (const signal of existing?.signals ?? []) {
        const key = `${Math.floor(signal.signalEpoch / granularity) * granularity}|${signal.direction}`;
        byCandleAndDirection.set(key, signal);
      }
      for (const signal of computed.signals) {
        const key = `${Math.floor(signal.signalEpoch / granularity) * granularity}|${signal.direction}`;
        if (!byCandleAndDirection.has(key)) byCandleAndDirection.set(key, signal);
      }
      const signals = [...byCandleAndDirection.values()]
        .sort((a, b) => a.signalEpoch - b.signalEpoch)
        .slice(-1000);
      const state = { ...computed, signals, latestSignal: signals[signals.length - 1] ?? null };
      return {
        ...previous,
        [symbol]: {
          ...(previous[symbol] ?? emptyTimeframes()),
          [granularity]: state,
        },
      };
    });
  }, []);

  // A signal is emitted on the first observed quote that crosses SMA360.
  // The per-timeframe gap is advanced on every tick, so a pullback cannot erase
  // an entry that has already been announced.
  const refreshLiveEntry = useCallback((symbol: string, granularity: number, candles: Candle[]) => {
    const timeframe = timeframeFor(granularity);
    if (!timeframe) return;
    const key = `${symbol}:${granularity}`;
    const previous = liveCrossRef.current[key];
    const nowEpoch = Math.floor(Date.now() / 1000);
    const latest = candles[candles.length - 1];
    if (!latest) return;
    const bucketEpoch = Math.floor(latest.epoch / granularity) * granularity;
    const sameBucket = previous?.bucketEpoch === bucketEpoch;
    const evaluation = evaluateLiveCrossover(
      timeframe, candles, nowEpoch,
      sameBucket ? previous?.gap : undefined,
      sameBucket ? previous?.price : undefined,
    );
    if (evaluation.gap == null) return;
    liveCrossRef.current[key] = { gap: evaluation.gap, price: latest.close, bucketEpoch };
    const signal = evaluation.signal;
    if (!signal) return;
    setStates((previousStates) => {
      const current = previousStates[symbol]?.[granularity]
        ?? computeTfState(timeframe, candles, nowEpoch);
      const bucket = Math.floor(signal.signalEpoch / granularity) * granularity;
      const alreadyIssued = current.signals.some((item) =>
        Math.floor(item.signalEpoch / granularity) * granularity === bucket && item.direction === signal.direction,
      );
      if (alreadyIssued) return previousStates;
      const signals = [...current.signals, signal]
        .sort((a, b) => a.signalEpoch - b.signalEpoch)
        .slice(-1000);
      return {
        ...previousStates,
        [symbol]: {
          ...(previousStates[symbol] ?? emptyTimeframes()),
          [granularity]: { ...current, signals, latestSignal: signals[signals.length - 1] ?? null },
        },
      };
    });
  }, []);

  // Refresh only outcome fields on every incoming price update. Signal creation
  // remains based on confirmed candles, but TP/SL hits are intrabar price events.
  const refreshOutcomes = useCallback((symbol: string, granularity: number, candles: Candle[]) => {
    setStates((previous) => {
      const current = previous[symbol]?.[granularity];
      const latestCandle = candles[candles.length - 1];
      if (!current?.signals.length || !latestCandle) return previous;
      let changed = false;
      const signals = current.signals.map((signal) => {
        if (signal.outcome.closed) return signal;
        const signalCandleEpoch = Math.floor(signal.signalEpoch / granularity) * granularity;
        // The signal is confirmed by the candle after the interpolated cross;
        // only candles after that confirmation candle may resolve its outcome.
        const firstOutcomeEpoch = signalCandleEpoch + granularity;
        if (!signal.live && latestCandle.epoch < firstOutcomeEpoch) return signal;
        // A live entry starts at the observed crossing tick. Use only the latest
        // quote (not the candle's earlier high/low) so pre-entry extremes cannot
        // falsely mark a target or stop as reached.
        const outcomeCandle = signal.live
          ? { ...latestCandle, high: latestCandle.close, low: latestCandle.close }
          : latestCandle;
        const latestHit = evaluateOutcome(signal.direction, signal.levels, [outcomeCandle]);
        const tp1Epoch = signal.outcome.tp1Epoch ?? latestHit.tp1Epoch;
        const tp2Epoch = signal.outcome.tp2Epoch ?? latestHit.tp2Epoch;
        const tp3Epoch = signal.outcome.tp3Epoch ?? latestHit.tp3Epoch;
        const slEpoch = signal.outcome.slEpoch ?? latestHit.slEpoch;
        const status: Signal['outcome']['status'] = tp3Epoch !== null ? 'TP3'
          : slEpoch !== null ? 'Stopped'
          : tp2Epoch !== null ? 'TP2'
          : tp1Epoch !== null ? 'TP1'
          : 'Open';
        const outcome = { tp1Epoch, tp2Epoch, tp3Epoch, slEpoch, status, closed: tp3Epoch !== null || slEpoch !== null };
        const signalChanged = outcome.tp1Epoch !== signal.outcome.tp1Epoch ||
          outcome.tp2Epoch !== signal.outcome.tp2Epoch ||
          outcome.tp3Epoch !== signal.outcome.tp3Epoch ||
          outcome.slEpoch !== signal.outcome.slEpoch ||
          outcome.status !== signal.outcome.status ||
          outcome.closed !== signal.outcome.closed;
        if (signalChanged) changed = true;
        return signalChanged ? { ...signal, outcome } : signal;
      });
      if (!changed) return previous;
      return {
        ...previous,
        [symbol]: {
          ...previous[symbol],
          [granularity]: {
            ...current,
            signals,
            latestSignal: signals[signals.length - 1] ?? null,
          },
        },
      };
    });
  }, []);

  useEffect(() => {
    const client = new DerivClient();
    const binanceStream = new BinanceStream();
    const binanceTradeStream = new BinanceTradeStream();
    let derivAssets: Asset[] = [];
    let binanceAssets: Asset[] = [];
    let derivLoaded = false;
    let binanceLoaded = false;
    let stopped = false;
    let binanceTradePollTimer: ReturnType<typeof setInterval> | null = null;
    const publishAssets = () => setAssets([...derivAssets, ...binanceAssets]);
    const markLoaded = () => {
      if (stopped) return;
      // Readiness follows the selected assets' providers. A slow optional Binance
      // catalogue must not leave Deriv-only dashboards stuck on "Connecting…".
      const selected = selectedRef.current;
      const selectedDeriv = selected.filter((symbol) => derivAssets.some((asset) => asset.symbol === symbol));
      const selectedBinance = selected.filter((symbol) => binanceAssets.some((asset) => asset.symbol === symbol));
      const knownSelected = selectedDeriv.length + selectedBinance.length;
      const ready = selected.length === 0
        ? derivLoaded || binanceLoaded
        : knownSelected > 0
          ? knownSelected === selected.length
            && (selectedDeriv.length === 0 || derivLoaded)
            && (selectedBinance.length === 0 || binanceLoaded)
          // A saved/legacy symbol may no longer exist in either catalogue.
          // Do not leave the entire workspace in an endless loading state.
          : derivLoaded || binanceLoaded;
      if (ready) setLoaded(true);
    };
    candlesRef.current = {};
    computedConfirmedRef.current = {};
    liveCrossRef.current = {};
    pendingPricesRef.current = {};
    pendingLastTickRef.current = null;
    if (priceFlushTimerRef.current) clearTimeout(priceFlushTimerRef.current);
    if (chartFlushTimerRef.current) clearTimeout(chartFlushTimerRef.current);
    if (secondChartFlushTimerRef.current) clearTimeout(secondChartFlushTimerRef.current);
    priceFlushTimerRef.current = null;
    chartFlushTimerRef.current = null;
    secondChartFlushTimerRef.current = null;
    pendingSecondChartUpdatesRef.current = {};
    pendingChartUpdatesRef.current = {};
    setStates({});
    setPrices({});
    setLoaded(false);
    setBinanceError(null);

    const hydrateMonthlyFromDaily = (symbol: string, dailyCandles: Candle[]) => {
      for (const timeframe of MONTHLY_TIMEFRAMES) {
        const months = timeframe.label === '1M' ? 1 : timeframe.label === '3M' ? 3 : timeframe.label === '6M' ? 6 : 12;
        const aggregated = aggregateCalendarMonthCandles(dailyCandles, months);
        candlesRef.current[symbol] ??= {};
        candlesRef.current[symbol][timeframe.granularity] = aggregated;
        pendingChartUpdatesRef.current[symbol] ??= {};
        pendingChartUpdatesRef.current[symbol][timeframe.granularity] = aggregated;
        const confirmedEpoch = latestConfirmedEpoch(aggregated, timeframe.granularity, Math.floor(Date.now() / 1000));
        const computeKey = `${symbol}:${timeframe.granularity}`;
        if (confirmedEpoch !== null && computedConfirmedRef.current[computeKey] !== confirmedEpoch) {
          computedConfirmedRef.current[computeKey] = confirmedEpoch;
          recompute(symbol, timeframe.granularity);
        }
      }
      if (!chartFlushTimerRef.current) {
        chartFlushTimerRef.current = setTimeout(() => {
          const updates = pendingChartUpdatesRef.current;
          pendingChartUpdatesRef.current = {};
          chartFlushTimerRef.current = null;
          setStates((previous) => {
            let changed = false;
            const next = { ...previous };
            for (const [assetSymbol, timeframeUpdates] of Object.entries(updates)) {
              const existingAsset = next[assetSymbol];
              if (!existingAsset) continue;
              let nextAsset = existingAsset;
              for (const [rawGranularity, chartCandles] of Object.entries(timeframeUpdates)) {
                const key = Number(rawGranularity);
                const existingState = nextAsset[key];
                if (!existingState || existingState.chartCandles === chartCandles) continue;
                if (nextAsset === existingAsset) nextAsset = { ...existingAsset };
                nextAsset[key] = { ...existingState, chartCandles };
                changed = true;
              }
              if (nextAsset !== existingAsset) next[assetSymbol] = nextAsset;
            }
            return changed ? next : previous;
          });
        }, LIVE_CHART_FLUSH_MS);
      }
    };

    const hydrateWeeklyFromDaily = (symbol: string, dailyCandles: Candle[]) => {
      const aggregated = aggregateDailyCandles(dailyCandles, WEEKLY_GRANULARITY);
      candlesRef.current[symbol] ??= {};
      candlesRef.current[symbol][WEEKLY_GRANULARITY] = aggregated;
      pendingChartUpdatesRef.current[symbol] ??= {};
      pendingChartUpdatesRef.current[symbol][WEEKLY_GRANULARITY] = aggregated;
      const confirmedEpoch = latestConfirmedEpoch(aggregated, WEEKLY_GRANULARITY, Math.floor(Date.now() / 1000));
      const computeKey = `${symbol}:${WEEKLY_GRANULARITY}`;
      if (confirmedEpoch !== null && computedConfirmedRef.current[computeKey] !== confirmedEpoch) {
        computedConfirmedRef.current[computeKey] = confirmedEpoch;
        recompute(symbol, WEEKLY_GRANULARITY);
      }
      if (!chartFlushTimerRef.current) {
        chartFlushTimerRef.current = setTimeout(() => {
          const updates = pendingChartUpdatesRef.current;
          pendingChartUpdatesRef.current = {};
          chartFlushTimerRef.current = null;
          setStates((previous) => {
            let changed = false;
            const next = { ...previous };
            for (const [assetSymbol, timeframeUpdates] of Object.entries(updates)) {
              const existingAsset = next[assetSymbol];
              if (!existingAsset) continue;
              let nextAsset = existingAsset;
              for (const [rawGranularity, chartCandles] of Object.entries(timeframeUpdates)) {
                const granularityKey = Number(rawGranularity);
                const existingState = nextAsset[granularityKey];
                if (!existingState || existingState.chartCandles === chartCandles) continue;
                nextAsset = { ...nextAsset, [granularityKey]: { ...existingState, chartCandles } };
                changed = true;
              }
              if (nextAsset !== existingAsset) next[assetSymbol] = nextAsset;
            }
            return changed ? next : previous;
          });
        }, LIVE_CHART_FLUSH_MS);
      }
    };

    const hydrateSyntheticFromHourly = (symbol: string, hourlyCandles: Candle[]) => {
      for (const timeframe of SYNTHETIC_TIMEFRAMES.filter((item) => item.granularity !== WEEKLY_GRANULARITY)) {
        const aggregated = aggregateHourlyCandles(hourlyCandles, timeframe.granularity);
        candlesRef.current[symbol] ??= {};
        candlesRef.current[symbol][timeframe.granularity] = aggregated;
        pendingChartUpdatesRef.current[symbol] ??= {};
        pendingChartUpdatesRef.current[symbol][timeframe.granularity] = aggregated;
        const confirmedEpoch = latestConfirmedEpoch(aggregated, timeframe.granularity, Math.floor(Date.now() / 1000));
        const computeKey = `${symbol}:${timeframe.granularity}`;
        if (confirmedEpoch !== null && computedConfirmedRef.current[computeKey] !== confirmedEpoch) {
          computedConfirmedRef.current[computeKey] = confirmedEpoch;
          recompute(symbol, timeframe.granularity);
        }
      }
      if (!chartFlushTimerRef.current) {
        chartFlushTimerRef.current = setTimeout(() => {
          const updates = pendingChartUpdatesRef.current;
          pendingChartUpdatesRef.current = {};
          chartFlushTimerRef.current = null;
          setStates((previous) => {
            let changed = false;
            const next = { ...previous };
            for (const [assetSymbol, timeframeUpdates] of Object.entries(updates)) {
              const existingAsset = next[assetSymbol];
              if (!existingAsset) continue;
              let nextAsset = existingAsset;
              for (const [rawGranularity, chartCandles] of Object.entries(timeframeUpdates)) {
                const granularityKey = Number(rawGranularity);
                const existingState = nextAsset[granularityKey];
                if (!existingState || existingState.chartCandles === chartCandles) continue;
                if (nextAsset === existingAsset) nextAsset = { ...existingAsset };
                nextAsset[granularityKey] = { ...existingState, chartCandles };
                changed = true;
              }
              if (nextAsset !== existingAsset) next[assetSymbol] = nextAsset;
            }
            return changed ? next : previous;
          });
        }, LIVE_CHART_FLUSH_MS);
      }
    };

    const queueLatestPrice = (symbol: string, candles: Candle[]) => {
      const latest = candles[candles.length - 1];
      if (!symbol || !latest) return;
      pendingLastTickRef.current = latest.epoch;
      pendingPricesRef.current[symbol] = latest.close;
      if (!priceFlushTimerRef.current) {
        priceFlushTimerRef.current = setTimeout(() => {
          const updates = pendingPricesRef.current;
          pendingPricesRef.current = {};
          priceFlushTimerRef.current = null;
          setPrices((previous) => ({ ...previous, ...updates }));
          if (pendingLastTickRef.current !== null) setLastTick(pendingLastTickRef.current);
          pendingLastTickRef.current = null;
        }, LIVE_PRICE_FLUSH_MS);
      }
    };

    const publishSecondChartHistory = (symbol: string, ticks: PriceTick[]) => {
      if (!symbol || ticks.length === 0) return;
      queueLatestPrice(symbol, [{ epoch: ticks[ticks.length - 1].epoch, open: ticks[ticks.length - 1].price, high: ticks[ticks.length - 1].price, low: ticks[ticks.length - 1].price, close: ticks[ticks.length - 1].price }]);
      candlesRef.current[symbol] ??= {};
      const updates: Record<number, Candle[]> = {};
      for (const timeframe of CHART_ONLY_TIMEFRAMES) {
        const candles = aggregatePriceTicks(ticks, timeframe.granularity, symbol);
        candlesRef.current[symbol][timeframe.granularity] = candles;
        updates[timeframe.granularity] = candles;
      }
      setStates((previous) => {
        const current = previous[symbol] ?? emptyTimeframes();
        const next = { ...current };
        for (const timeframe of CHART_ONLY_TIMEFRAMES) {
          const candles = updates[timeframe.granularity];
          next[timeframe.granularity] = {
            ...computeTfState(timeframe, candles, Math.floor(Date.now() / 1000)),
            chartCandles: candles,
          };
        }
        return { ...previous, [symbol]: next };
      });
    };

    const applyTick = (symbol: string, epoch: number, price: number) => {
      if (!symbol || !watchedRef.current.has(symbol) || !Number.isFinite(epoch) || !Number.isFinite(price)) return;
      queueLatestPrice(symbol, [{ epoch, open: price, high: price, low: price, close: price }]);
      candlesRef.current[symbol] ??= {};
      for (const timeframe of LIVE_TIMEFRAMES) {
        const granularity = timeframe.granularity;
        const bucketEpoch = Math.floor(epoch / granularity) * granularity;
        const current = candlesRef.current[symbol][granularity] ?? [];
        const last = current[current.length - 1];
        let next: Candle[];
        if (last?.epoch === bucketEpoch) {
          next = [...current.slice(0, -1), {
            ...last, high: Math.max(last.high, price), low: Math.min(last.low, price), close: price,
          }];
        } else {
          next = [...current, { epoch: bucketEpoch, open: price, high: price, low: price, close: price, symbol }].slice(-1500);
        }
        candlesRef.current[symbol][granularity] = next;
        refreshOutcomes(symbol, granularity, next);
        refreshLiveEntry(symbol, granularity, next);
        const confirmedEpoch = latestConfirmedEpoch(next, granularity, Math.floor(Date.now() / 1000));
        const computeKey = `${symbol}:${granularity}`;
        if (confirmedEpoch !== null && computedConfirmedRef.current[computeKey] !== confirmedEpoch) {
          computedConfirmedRef.current[computeKey] = confirmedEpoch;
          recompute(symbol, granularity);
        }
        pendingSecondChartUpdatesRef.current[symbol] ??= {};
        pendingSecondChartUpdatesRef.current[symbol][granularity] = next;
      }
      if (!secondChartFlushTimerRef.current) {
        secondChartFlushTimerRef.current = setTimeout(() => {
          const updates = pendingSecondChartUpdatesRef.current;
          pendingSecondChartUpdatesRef.current = {};
          secondChartFlushTimerRef.current = null;
          setStates((previous) => {
            const next = { ...previous };
            for (const [assetSymbol, timeframeUpdates] of Object.entries(updates)) {
              const current = next[assetSymbol] ?? emptyTimeframes();
              const updated = { ...current };
              for (const timeframe of LIVE_TIMEFRAMES) {
                const candles = timeframeUpdates[timeframe.granularity];
                if (!candles) continue;
                const base = updated[timeframe.granularity] ?? computeTfState(timeframe, candles, Math.floor(Date.now() / 1000));
                updated[timeframe.granularity] = {
                  ...base,
                  // Tick flushes refresh the live chart only. Signal candles and freshness
                  // remain tied to the latest fully closed seconds candle.
                  chartCandles: candles,
                };
              }
              next[assetSymbol] = updated;
            }
            return next;
          });
        }, LIVE_CHART_FLUSH_MS);
      }
    };

    const applyCandle = (symbol: string, granularity: number, candle: Candle) => {
      if (!symbol || !watchedRef.current.has(symbol)) return;
      queueLatestPrice(symbol, [candle]);
      candlesRef.current[symbol] ??= {};
      const nextCandles = mergeCandle(candlesRef.current[symbol][granularity] ?? [], candle);
      candlesRef.current[symbol][granularity] = nextCandles;
      refreshOutcomes(symbol, granularity, nextCandles);
      refreshLiveEntry(symbol, granularity, nextCandles);
      if (granularity === HOURLY_GRANULARITY) hydrateSyntheticFromHourly(symbol, nextCandles);
      if (granularity === DAILY_GRANULARITY) { hydrateWeeklyFromDaily(symbol, nextCandles); hydrateMonthlyFromDaily(symbol, nextCandles); }
      // Keep chart candles live independently from closed-candle signal calculations.
      pendingChartUpdatesRef.current[symbol] ??= {};
      pendingChartUpdatesRef.current[symbol][granularity] = nextCandles;
      if (!chartFlushTimerRef.current) {
        chartFlushTimerRef.current = setTimeout(() => {
          const updates = pendingChartUpdatesRef.current;
          pendingChartUpdatesRef.current = {};
          chartFlushTimerRef.current = null;
          setStates((previous) => {
            let changed = false;
            const next = { ...previous };
            for (const [assetSymbol, timeframeUpdates] of Object.entries(updates)) {
              const existingAsset = next[assetSymbol] ?? emptyTimeframes();
              let nextAsset = existingAsset;
              for (const [rawGranularity, chartCandles] of Object.entries(timeframeUpdates)) {
                const granularityKey = Number(rawGranularity);
                const timeframe = timeframeFor(granularityKey);
                if (!timeframe) continue;
                const existingState = nextAsset[granularityKey] ?? computeTfState(timeframe, chartCandles, Math.floor(Date.now() / 1000));
                if (existingState.chartCandles === chartCandles) continue;
                if (nextAsset === existingAsset) nextAsset = { ...existingAsset };
                nextAsset[granularityKey] = { ...existingState, chartCandles };
                changed = true;
              }
              if (nextAsset !== existingAsset) next[assetSymbol] = nextAsset;
            }
            return changed ? next : previous;
          });
        }, LIVE_CHART_FLUSH_MS);
      }
      const confirmedEpoch = latestConfirmedEpoch(nextCandles, granularity, Math.floor(Date.now() / 1000));
      const computeKey = `${symbol}:${granularity}`;
      if (confirmedEpoch !== null && computedConfirmedRef.current[computeKey] !== confirmedEpoch) {
        computedConfirmedRef.current[computeKey] = confirmedEpoch;
        recompute(symbol, granularity);
      }
    };

    const unsubStatus = client.onStatus((nextStatus, detail) => {
      setStatus({ status: nextStatus, detail });
    });

    const unsubOpen = client.onOpen(() => {
      setLoaded(false);
      derivLoaded = false;
      void client.forgetAllTicks();
      client.forgetAllCandles().finally(() => {
        client
          .loadActiveSymbols()
          .then((symbols) => {
            derivAssets = symbols.map(toAsset);
            publishAssets();
            const currentAssets = selectedRef.current.filter((symbol) =>
              symbols.some((item) => item.symbol === symbol),
            );
            const allSymbols = symbols.map((item) => item.symbol);
            // Keep every discovered market eligible for background Super 13 scanning.
            watchedRef.current = new Set([...allSymbols, ...binanceAssets.map((asset) => asset.symbol)]);
            const selectedM30Tasks = currentAssets.map((symbol) => () =>
              client
                .subscribeCandles(symbol, M30_GRANULARITY, ALL_ASSET_M30_HISTORY)
                .then((candles) => {
                  candlesRef.current[symbol] ??= {};
                  candlesRef.current[symbol][M30_GRANULARITY] = candles;
                  queueLatestPrice(symbol, candles);
                  const confirmedEpoch = latestConfirmedEpoch(candles, M30_GRANULARITY, Math.floor(Date.now() / 1000));
                  if (confirmedEpoch !== null) computedConfirmedRef.current[`${symbol}:${M30_GRANULARITY}`] = confirmedEpoch;
                  recompute(symbol, M30_GRANULARITY);
                }),
            );
            const selectedTickTasks = currentAssets.map((symbol) => () =>
              client.subscribeTicks(symbol, 2500).then((ticks) => publishSecondChartHistory(symbol, ticks)),
            );
            const selectedHigherTimeframeTasks = currentAssets.flatMap((symbol) =>
              NATIVE_TIMEFRAMES.filter((timeframe) => timeframe.granularity !== M30_GRANULARITY).map((timeframe) => () =>
                client
                  .subscribeCandles(symbol, timeframe.granularity, timeframe.granularity === DAILY_GRANULARITY ? 5000 : timeframe.candleCount)
                  .then((candles) => {
                    candlesRef.current[symbol] ??= {};
                    candlesRef.current[symbol][timeframe.granularity] = candles;
              queueLatestPrice(symbol, candles);
                    const confirmedEpoch = latestConfirmedEpoch(candles, timeframe.granularity, Math.floor(Date.now() / 1000));
                    if (confirmedEpoch !== null) computedConfirmedRef.current[`${symbol}:${timeframe.granularity}`] = confirmedEpoch;
                    recompute(symbol, timeframe.granularity);
                    if (timeframe.granularity === HOURLY_GRANULARITY) hydrateSyntheticFromHourly(symbol, candles);
                    if (timeframe.granularity === DAILY_GRANULARITY) { hydrateWeeklyFromDaily(symbol, candles); hydrateMonthlyFromDaily(symbol, candles); }
                  }),
              ),
            );
            const selectedSet = new Set(currentAssets);
            const backgroundSymbols = allSymbols.filter((symbol) => !selectedSet.has(symbol));
            // Load H1 across the whole market universe first: the watchlist ROC and
            // daily movers depend on hourly history. Previously each symbol queued
            // D1 before H1, delaying useful watchlist data behind the full scan.
            const backgroundMarketTasks = [
              ...NATIVE_TIMEFRAMES.filter((timeframe) => timeframe.granularity === HOURLY_GRANULARITY),
              ...NATIVE_TIMEFRAMES.filter((timeframe) => timeframe.granularity !== HOURLY_GRANULARITY),
            ].flatMap((timeframe) => backgroundSymbols.map((symbol) => () => {
              const granularity = timeframe.granularity;
              const historyCount = granularity === M30_GRANULARITY ? ALL_ASSET_M30_HISTORY : timeframe.candleCount;
              return client.subscribeCandles(symbol, granularity, historyCount).then((candles) => {
                candlesRef.current[symbol] ??= {};
                candlesRef.current[symbol][granularity] = candles;
              queueLatestPrice(symbol, candles);
                const confirmedEpoch = latestConfirmedEpoch(candles, granularity, Math.floor(Date.now() / 1000));
                if (confirmedEpoch !== null) computedConfirmedRef.current[`${symbol}:${granularity}`] = confirmedEpoch;
                recompute(symbol, granularity);
                if (granularity === HOURLY_GRANULARITY) hydrateSyntheticFromHourly(symbol, candles);
                if (granularity === DAILY_GRANULARITY) { hydrateWeeklyFromDaily(symbol, candles); hydrateMonthlyFromDaily(symbol, candles); }
              });
            }));

            // Prioritise selected dashboard feeds; finish the all-market scan setup in the background.
            return client.staggerSubscriptions([
              ...selectedM30Tasks,
              ...selectedHigherTimeframeTasks,
              ...selectedTickTasks,
            ]).then(() => {
              derivLoaded = true;
              markLoaded();
              // Complete the same ten-timeframe scan for every unselected Deriv market.
              // Selected assets retain their prioritised feeds above.
              if (backgroundMarketTasks.length > 0) void client.staggerSubscriptions(backgroundMarketTasks);
            });
          })
          .catch((error: Error) => {
            setStatus({ status: 'error', detail: error.message });
          });
      });
    });

    const unsubOhlc = client.onOhlc(({ granularity, candle }) => {
      applyCandle(candle.symbol ?? '', granularity, candle);
    });
    const unsubTick = client.onTick(({ symbol, epoch, price }) => applyTick(symbol, epoch, price));

    // Binance spot is an additional public market-data source. Its assets use
    // the same 13 timeframe calculations and state model as Deriv assets.
    void loadBinanceAssets().then(async (markets) => {
      if (stopped) return;
      binanceAssets = markets.map((market) => ({
        symbol: market.symbol, name: market.name, fullName: market.displayName,
        digits: market.digits, exchange: 'BINANCE' as const,
      }));
      publishAssets();
      // Super Signal scans the full Binance spot universe, not only dashboard selections.
      const allMarkets = binanceAssets;
      watchedRef.current = new Set([...watchedRef.current, ...allMarkets.map((asset) => asset.symbol)]);
      const loadMarketTasks = (markets: Asset[]) => markets.flatMap((asset) =>
        NATIVE_TIMEFRAMES.map((timeframe) => async () => {
          const isSelected = selectedRef.current.includes(asset.symbol);
          const historyCount = timeframe.granularity === DAILY_GRANULARITY && isSelected ? 12000 : timeframe.candleCount;
          const candles = await fetchBinanceCandles(asset.symbol, timeframe, historyCount);
          if (stopped) return;
          candlesRef.current[asset.symbol] ??= {};
          candlesRef.current[asset.symbol][timeframe.granularity] = candles;
          queueLatestPrice(asset.symbol, candles);
          const confirmedEpoch = latestConfirmedEpoch(candles, timeframe.granularity, Math.floor(Date.now() / 1000));
          if (confirmedEpoch !== null) computedConfirmedRef.current[`${asset.symbol}:${timeframe.granularity}`] = confirmedEpoch;
          recompute(asset.symbol, timeframe.granularity);
          refreshLiveEntry(asset.symbol, timeframe.granularity, candles);
          if (timeframe.granularity === HOURLY_GRANULARITY) hydrateSyntheticFromHourly(asset.symbol, candles);
          if (timeframe.granularity === DAILY_GRANULARITY) { hydrateWeeklyFromDaily(asset.symbol, candles); hydrateMonthlyFromDaily(asset.symbol, candles); }
        }),
      );
      const selectedMarkets = allMarkets.filter((asset) => selectedRef.current.includes(asset.symbol));
      const backgroundMarkets = allMarkets.filter((asset) => !selectedRef.current.includes(asset.symbol));
      // Load selected Binance assets first so the rest of the dashboard becomes usable quickly.
      await runTasksInBatches(loadMarketTasks(selectedMarkets), 8);
      if (stopped) return;
      if (selectedMarkets.length > 0) {
        const recentTrades = await Promise.all(selectedMarkets.map(async (asset) => ({
          asset,
          trades: await fetchBinanceRecentTrades(asset.symbol).catch(() => []),
        })));
        if (stopped) return;
        const lastPolledTrade = new Map<string, { epoch: number; price: number }>();
        for (const item of recentTrades) {
          publishSecondChartHistory(item.asset.symbol, item.trades.map((trade) => ({ symbol: item.asset.symbol, ...trade })));
          const latest = item.trades[item.trades.length - 1];
          if (latest) lastPolledTrade.set(item.asset.symbol, latest);
        }
        binanceTradeStream.start(selectedMarkets.map((asset) => asset.symbol), (symbol, epoch, price) => applyTick(symbol, epoch, price));
        // REST polling is a safety net if a browser/network blocks the Binance
        // WebSocket. It keeps selected crypto charts, entries and targets live.
        binanceTradePollTimer = setInterval(() => {
          for (const asset of selectedMarkets) {
            void fetchBinanceRecentTrades(asset.symbol, 100).then((trades) => {
              for (const trade of trades) {
                const previous = lastPolledTrade.get(asset.symbol);
                if (previous && (trade.epoch < previous.epoch ||
                    (trade.epoch === previous.epoch && trade.price === previous.price))) continue;
                applyTick(asset.symbol, trade.epoch, trade.price);
                lastPolledTrade.set(asset.symbol, trade);
              }
            }).catch(() => undefined);
          }
        }, 10_000);
      }
      binanceStream.start(allMarkets.map((asset) => asset.symbol), NATIVE_TIMEFRAMES, (granularity, candle) => applyCandle(candle.symbol ?? '', granularity, candle));
      binanceLoaded = true;
      markLoaded();
      // Continue filling the all-market Super Signal scan without blocking the dashboard.
      void runTasksInBatches(loadMarketTasks(backgroundMarkets), 8);
    }).catch((error: Error) => {
      if (stopped) return;
      binanceLoaded = true;
      const message = error instanceof Error ? error.message : 'Unknown Binance catalogue error';
      setBinanceError(message);
      setStatus((previous) => ({ ...previous, detail: `Binance market data unavailable: ${message}` }));
      markLoaded();
    });

    client.start();
    return () => {
      stopped = true;
      binanceStream.stop();
      binanceTradeStream.stop();
      if (binanceTradePollTimer) clearInterval(binanceTradePollTimer);
      unsubStatus();
      unsubOpen();
      unsubOhlc();
      unsubTick();
      if (priceFlushTimerRef.current) clearTimeout(priceFlushTimerRef.current);
      if (chartFlushTimerRef.current) clearTimeout(chartFlushTimerRef.current);
      if (secondChartFlushTimerRef.current) clearTimeout(secondChartFlushTimerRef.current);
      priceFlushTimerRef.current = null;
      chartFlushTimerRef.current = null;
      secondChartFlushTimerRef.current = null;
      pendingSecondChartUpdatesRef.current = {};
      pendingChartUpdatesRef.current = {};
      client.stop();
    };
  }, [activeSymbolsKey, retryNonce, recompute, refreshLiveEntry, refreshOutcomes]);

  return { assets, states, status, lastTick, prices, loaded, binanceError, retryBinance };
}