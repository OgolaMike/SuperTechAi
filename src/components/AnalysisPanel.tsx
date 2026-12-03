import { useEffect, useMemo, useState } from 'react';
import { AnalysisNewsCalendar } from '@/components/AnalysisNewsCalendar';
import { Activity, BrainCircuit, CheckCircle2, Clock3, ShieldAlert, Sparkles } from 'lucide-react';
import { TIMEFRAMES, isStale, formatDateTime, type Asset, type TfState } from '@/lib/sma';
import type { SuperSignal } from '@/lib/intelligence';
import type { StopOrderIdea } from '@/lib/stopOrders';
import { flattenSignals } from '@/lib/signals';
import { buildIndependentStrategyAssessments } from '@/lib/independentStrategies';
import { evaluateStrategyConfluence, type StrategyAssessment } from '@/lib/strategyConfluence';

type Props = { assets: Asset[]; states: Record<string, Record<number, TfState>>; prices: Record<string, number>; superSignals: SuperSignal[]; pendingOrderIdeas: StopOrderIdea[]; loaded: boolean; nowEpoch: number; initialSymbol?: string };

export function AnalysisPanel({ assets, states, prices, superSignals, pendingOrderIdeas, loaded, nowEpoch, initialSymbol }: Props) {
  const [symbol, setSymbol] = useState(initialSymbol ?? assets[0]?.symbol ?? '');
  const [timeframe, setTimeframe] = useState('H4');
  useEffect(() => {
    if (initialSymbol && assets.some((item) => item.symbol === initialSymbol)) setSymbol(initialSymbol);
  }, [initialSymbol, assets]);
  const asset = assets.find((item) => item.symbol === symbol) ?? assets[0];
  const activeSymbol = asset?.symbol ?? symbol;
  const assetStates = states[activeSymbol] ?? {};
  const price = prices[activeSymbol];
  const signal = superSignals.find((item) => item.symbol === activeSymbol);
  const pendingIdea = pendingOrderIdeas.find((item) => item.symbol === activeSymbol && item.status === 'WAITING');
  const selectedTf = TIMEFRAMES.find((item) => item.label === timeframe) ?? TIMEFRAMES.find((item) => item.label === 'H4')!;
  const selectedState = assetStates[selectedTf.granularity];
  const h4 = assetStates[TIMEFRAMES.find((item) => item.label === 'H4')!.granularity];
  const h4Signal = h4?.latestSignal && !h4.latestSignal.outcome.closed ? h4.latestSignal : null;

  const strategyAssessments = useMemo(() => buildIndependentStrategyAssessments(
    assets, states, flattenSignals(assets, states), pendingOrderIdeas, superSignals, nowEpoch,
  ), [assets, states, pendingOrderIdeas, superSignals, nowEpoch]);
  const activeConfluence = useMemo(() => evaluateStrategyConfluence(strategyAssessments, nowEpoch).find((item) => item.symbol === activeSymbol), [strategyAssessments, nowEpoch, activeSymbol]);
  const strategyConflict = activeConfluence?.status === 'CONFLICT';
  const latestAssessment = (id: string): StrategyAssessment | undefined => strategyAssessments
    .filter((item) => item.symbol === activeSymbol && item.strategyId === id)
    .sort((a, b) => b.signalEpoch - a.signalEpoch)[0];
  const assessmentStatus = (item?: StrategyAssessment) => !item
    ? 'No fresh setup'
    : `${item.status === 'SIGNAL' ? item.direction : item.status} · ${formatDateTime(item.signalEpoch)}`;

  const report = useMemo(() => {
    const reads = TIMEFRAMES.map((item) => {
      const state = assetStates[item.granularity];
      const fresh = !!state && !isStale(state, nowEpoch) && state.lastClose != null && state.currentSma != null;
      const bias = !fresh ? 'Unavailable' : state!.lastClose! > state!.currentSma! ? 'Bullish' : state!.lastClose! < state!.currentSma! ? 'Bearish' : 'Neutral';
      return { ...item, fresh, bias };
    });
    const valid = reads.filter((item) => item.fresh);
    const confirmedCandles = selectedState?.candles ?? [];
    const liveCandles = selectedState?.chartCandles ?? [];
    // Keep the briefing useful when confirmed history is still loading, while
    // clearly marking chart-only evidence as provisional and never using it
    // to create or confirm a trade signal.
    const provisional = confirmedCandles.length < 2 && liveCandles.length >= 2;
    const candles = confirmedCandles.length >= 2 ? confirmedCandles : liveCandles;
    const recent = candles.slice(-30);
    const midpoint = Math.floor(recent.length / 2);
    const earlier = recent.slice(0, midpoint);
    const later = recent.slice(midpoint);
    const earlierHigh = earlier.length ? Math.max(...earlier.map((item) => item.high)) : null;
    const laterHigh = later.length ? Math.max(...later.map((item) => item.high)) : null;
    const earlierLow = earlier.length ? Math.min(...earlier.map((item) => item.low)) : null;
    const laterLow = later.length ? Math.min(...later.map((item) => item.low)) : null;
    const structure = earlier.length < 5 || later.length < 5 ? 'Building structure'
      : laterHigh! > earlierHigh! && laterLow! > earlierLow! ? 'Higher highs · higher lows'
      : laterHigh! < earlierHigh! && laterLow! < earlierLow! ? 'Lower highs · lower lows'
      : 'Mixed / range structure';
    const closes = candles.slice(-6).map((item) => item.close);
    const rsiCloses = candles.slice(-15).map((item) => item.close);
    const changes = rsiCloses.slice(1).map((close, index) => close - rsiCloses[index]);
    const gains = changes.filter((change) => change > 0);
    const losses = changes.filter((change) => change < 0).map((change) => Math.abs(change));
    const averageGain = gains.reduce((sum, value) => sum + value, 0) / 14;
    const averageLoss = losses.reduce((sum, value) => sum + value, 0) / 14;
    const rsi14 = changes.length === 14
      ? averageLoss === 0 ? (averageGain === 0 ? 50 : 100)
        : 100 - (100 / (1 + averageGain / averageLoss))
      : null;
    const rsiState = rsi14 == null ? 'Insufficient candles'
      : rsi14 >= 70 ? 'Elevated'
      : rsi14 <= 30 ? 'Depressed' : 'Neutral range';
    return {
      reads,
      provisional,
      candleCount: candles.length,
      evidenceTime: candles.length ? candles[candles.length - 1].epoch : null,
      structure,
      valid: valid.length,
      bullish: valid.filter((item) => item.bias === 'Bullish').length,
      bearish: valid.filter((item) => item.bias === 'Bearish').length,
      support: recent.length ? Math.min(...recent.map((item) => item.low)) : null,
      resistance: recent.length ? Math.max(...recent.map((item) => item.high)) : null,
      momentum: closes.length >= 2 ? closes[closes.length - 1] - closes[0] : null,
      momentumPct: closes.length >= 2 && closes[0] !== 0 ? ((closes[closes.length - 1] - closes[0]) / closes[0]) * 100 : null,
      rsi14,
      rsiState,
      averageRangePct: recent.length && recent[recent.length - 1].close ? recent.reduce((sum, candle) => sum + ((candle.high - candle.low) / candle.close) * 100, 0) / recent.length : null,
      consensus: valid.length ? Math.round((Math.max(valid.filter((item) => item.bias === 'Bullish').length, valid.filter((item) => item.bias === 'Bearish').length) / valid.length) * 100) : 0,
      marketMode: valid.length < 3 ? 'Insufficient data' : Math.abs(valid.filter((item) => item.bias === 'Bullish').length - valid.filter((item) => item.bias === 'Bearish').length) <= 1 ? 'Mixed / ranging' : 'Directional trend',
    };
  }, [assetStates, selectedState, nowEpoch]);

  // A fresh opposing strategy signal vetoes an otherwise eligible recommendation.
  // The underlying signal engines and their price levels remain unchanged.
  const decision = strategyConflict ? 'WAIT' : signal?.direction ?? pendingIdea?.type ?? 'WAIT';
  const levels = strategyConflict ? null : signal?.levels ?? null;
  const entryValue = strategyConflict ? null : levels?.entry ?? pendingIdea?.entry ?? null;
  const stopValue = strategyConflict ? null : levels?.stopLoss ?? pendingIdea?.stopLoss ?? null;
  const targetOne = strategyConflict ? null : levels?.tp1 ?? pendingIdea?.takeProfit ?? null;
  const targetTwo = strategyConflict ? null : levels?.tp2 ?? pendingIdea?.takeProfit ?? null;
  const digits = asset?.digits ?? 4;
  const fmt = (value: number | null | undefined) => value == null || !Number.isFinite(value) ? '—' : value.toFixed(digits);
  const tone = decision === 'BUY' || decision === 'BUY LIMIT' ? 'text-emerald-400' : decision === 'SELL' || decision === 'SELL LIMIT' ? 'text-rose-400' : 'text-amber-300';
  const hasLivePrice = Number.isFinite(price);

  return <main className="mt-7 space-y-5">
    <section className="relative overflow-hidden rounded-3xl border border-accent/30 bg-gradient-to-br from-[#10243b] via-[#0a1424] to-[#080e19] p-5 shadow-[0_24px_80px_rgba(0,0,0,.28)] sm:p-7">
      <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-accent/15 blur-3xl" />
      <div className="relative flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div><p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.24em] text-accent"><BrainCircuit className="h-4 w-4" /> SuperTech Intelligence</p><h1 className="mt-2 text-3xl font-black tracking-tight text-white sm:text-4xl">Asset Analysis</h1><p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-300">Choose a market. Review the evidence. Get one coordinated decision with clear levels and conditions.</p></div>
        <div className="grid w-full gap-2 sm:grid-cols-[1fr_130px] lg:w-[430px]">
          <label className="text-xs font-semibold text-slate-300">Choose asset<select value={activeSymbol} onChange={(event) => setSymbol(event.target.value)} className="mt-1.5 h-12 w-full rounded-xl border border-white/15 bg-[#0a1424] px-3 text-sm text-white outline-none focus:border-accent">{assets.map((item) => <option key={item.symbol} value={item.symbol}>{item.name} · {item.symbol}</option>)}</select></label>
          <label className="text-xs font-semibold text-slate-300">Focus timeframe<select value={timeframe} onChange={(event) => setTimeframe(event.target.value)} className="mt-1.5 h-12 w-full rounded-xl border border-white/15 bg-[#0a1424] px-3 text-sm text-white outline-none focus:border-accent">{TIMEFRAMES.map((item) => <option key={item.label} value={item.label}>{item.label}</option>)}</select></label>
        </div>
      </div>
      <div className="relative mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4"><Metric label="Live price" value={hasLivePrice ? fmt(price) : loaded ? 'Unavailable' : 'Connecting'} /><Metric label="Fresh timeframes" value={`${report.valid}/${TIMEFRAMES.length}`} /><Metric label="Bullish reads" value={String(report.bullish)} /><Metric label="Bearish reads" value={String(report.bearish)} /></div>
    </section>

    {(!hasLivePrice || report.valid < 3) && <section role="status" className="rounded-2xl border border-amber-400/25 bg-amber-400/[.045] p-4">
      <div className="flex items-start gap-3">
        <Clock3 className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
        <div>
          <p className="text-sm font-bold text-ink">{!hasLivePrice && !loaded ? 'Connecting to live market evidence' : !hasLivePrice ? 'Live price is unavailable' : report.valid === 0 ? 'No fresh candle evidence received' : 'Analysis is using limited live evidence'}</p>
          <p className="mt-1 text-xs leading-relaxed text-ink-2">{!hasLivePrice && !loaded
            ? 'The Analysis workspace is ready. Market readings will populate as the selected asset feed connects.'
            : !hasLivePrice
              ? `No current price has been received for ${activeSymbol}. Check that market feed while reviewing any available candle evidence.`
              : report.valid === 0
              ? `No timeframe currently has fresh confirmed candles for ${activeSymbol}. Check the market connection or select another available asset; no direction or trade levels will be invented.`
              : `Only ${report.valid} of ${TIMEFRAMES.length} timeframes currently have fresh readings for ${activeSymbol}. Structure and strategy assessments remain provisional until enough confirmed candle data is available.`}</p>
        </div>
      </div>
    </section>}

    <section className="grid gap-4 lg:grid-cols-3">
      <article className="rounded-3xl border border-line/15 bg-surface/[.04] p-5 lg:col-span-2">
        <div className="flex items-center justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-[.2em] text-accent">Intelligence briefing</p><h2 className="mt-1 text-xl font-bold text-ink">What the market is telling us</h2></div><span className="rounded-full border border-line/15 px-2.5 py-1 text-[10px] font-semibold text-ink-3">{timeframe} focus</span></div>
        <p className="mt-3 text-sm leading-relaxed text-ink-2">{report.valid < 3 ? 'There is not enough fresh timeframe data to establish a reliable market direction. Wait for more confirmed candles before drawing a conclusion.' : report.bullish > report.bearish ? 'The available timeframe readings lean bullish: ' + report.bullish + ' bullish against ' + report.bearish + ' bearish. Recent candle structure: ' + report.structure + '. This is directional context, not an entry signal. Look for a valid strategy trigger and ensure price has not already moved too far from its planned entry.' : report.bearish > report.bullish ? 'The available timeframe readings lean bearish: ' + report.bearish + ' bearish against ' + report.bullish + ' bullish. Recent candle structure: ' + report.structure + '. This is directional context, not an entry signal. Wait for a valid strategy trigger and avoid selling directly into nearby support.' : 'The timeframe evidence is balanced. There is no clear directional advantage at present; waiting for structure to resolve is preferable to forcing a trade.'}</p>
        {report.provisional && <p className="mt-3 rounded-xl border border-amber-400/20 bg-amber-400/[.04] p-3 text-xs leading-relaxed text-amber-200">Using {report.candleCount} live chart candles while confirmed history loads. This provisional market context is not used to confirm a trade or calculate entry, stop or target levels.</p>}
        {report.candleCount === 0 && <p className="mt-3 rounded-xl border border-amber-400/20 bg-amber-400/[.04] p-3 text-xs text-amber-200">No candle history has reached this analysis view for {activeSymbol} yet. Live price and confirmed timeframe evidence remain unavailable until the market feed responds.</p>}
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
          <Metric label="Momentum (6 closes)" value={report.momentumPct == null ? '—' : (report.momentumPct >= 0 ? '+' : '') + report.momentumPct.toFixed(2) + '%'} />
          <Metric label="Average candle range" value={report.averageRangePct == null ? '—' : report.averageRangePct.toFixed(2) + '%'} />
          <Metric label="Directional agreement" value={report.valid ? report.consensus + '%' : '—'} />
          <Metric label="Candle structure" value={report.structure} />
          <Metric label="Market condition" value={report.marketMode} />
          <Metric label="RSI (14)" value={report.rsi14 == null ? '—' : report.rsi14.toFixed(1) + ' · ' + report.rsiState} />
        </div>
      </article>
      <article className="rounded-3xl border border-line/15 bg-surface/[.04] p-5">
        <div className="flex items-center gap-2"><ShieldAlert className="h-4 w-4 text-accent" /><h2 className="font-bold text-ink">Trade readiness</h2></div>
        <div className="mt-4 space-y-3 text-xs">
          <Readiness label="Live price available" ready={hasLivePrice} detail={hasLivePrice ? 'Market price received' : 'Waiting for market feed'} />
          <Readiness label="Fresh timeframe evidence" ready={report.valid >= 3} detail={report.valid + ' of ' + TIMEFRAMES.length + ' timeframes fresh'} />
          <Readiness label="Confirmed H4 trigger" ready={!!h4Signal} detail={h4Signal ? 'H4 ' + h4Signal.direction + ' trigger active' : 'No active H4 trigger'} />
          <Readiness label="Unified confirmation" ready={!!signal && !strategyConflict} detail={strategyConflict ? 'Opposing strategy evidence — wait' : signal ? signal.agreeing + '/' + signal.validReads + ' aligned' : 'Full confirmation not met'} />
          <Readiness label="Trade levels available" ready={entryValue != null && stopValue != null && targetOne != null} detail={entryValue != null && stopValue != null && targetOne != null ? 'Entry, stop and target calculated' : 'No complete trade plan'} />
        </div>
        <p className="mt-4 border-t border-line/10 pt-3 text-[10px] leading-relaxed text-ink-3">A trade is not considered ready just because the market has a bullish or bearish bias. All critical conditions must be met.</p>
      </article>
    </section>

    <section className="grid gap-4 xl:grid-cols-[1.15fr_.85fr]">
      <article className="rounded-3xl border border-line/15 bg-surface/[.04] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-[.2em] text-accent">SuperTech recommendation</p><h2 className="mt-1 text-xl font-bold text-ink">What should you do?</h2></div><span className={`rounded-full border border-current/25 px-3 py-1.5 text-xs font-black tracking-wider ${tone}`}>{decision}</span></div>
        <p className="mt-3 text-sm leading-relaxed text-ink-2">{strategyConflict ? activeConfluence?.explanation ?? 'Independent strategy signals disagree. Wait for the conflict to resolve.' : signal ? 'The H4 primary signal has passed the platform multi-timeframe confirmation rules.' : pendingIdea ? `${pendingIdea.patternType} is approaching its ${pendingIdea.type} zone. This is a pending idea, not a market entry.` : h4Signal ? 'An H4 trigger exists, but complete multi-timeframe confirmation is not yet satisfied. Wait.' : 'No fresh, fully confirmed setup is available. Wait for a valid candle close and confirmation.'}</p>
        {entryValue != null && stopValue != null && targetOne != null ? <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4"><Metric label={pendingIdea && !signal ? 'Pending entry' : 'Entry'} value={fmt(entryValue)} /><Metric label="Stop loss" value={fmt(stopValue)} /><Metric label="Target 1" value={fmt(targetOne)} /><Metric label="Target 2" value={fmt(targetTwo)} /></div> : <div className="mt-4 rounded-2xl border border-amber-400/20 bg-amber-400/[.05] p-4 text-sm text-ink-2"><ShieldAlert className="mr-2 inline h-4 w-4 text-amber-300" />No confirmed trade levels. SuperTech will not invent an entry, stop or target.</div>}
        {signal && <p className="mt-4 text-xs text-ink-3">Confluence: {signal.agreeing}/{signal.validReads} timeframes · {signal.gradePercent}% supporting alignment · {signal.classification}</p>}
        <div className="mt-5 flex items-start gap-2 rounded-xl border border-line/10 bg-surface/[.025] p-3 text-xs leading-relaxed text-ink-3"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-accent" />Manual-trading guidance only. Confirm live price, spread, execution conditions and position risk. This analysis does not place trades.</div>
      </article>
      <article className="rounded-3xl border border-line/15 bg-surface/[.04] p-5 sm:p-6"><div className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-accent" /><h2 className="font-bold text-ink">Market structure</h2></div><div className="mt-4 grid grid-cols-2 gap-3"><Metric label="Recent support" value={fmt(report.support)} /><Metric label="Recent resistance" value={fmt(report.resistance)} /><Metric label="Selected timeframe" value={timeframe} /><Metric label="Recent momentum" value={report.momentum == null ? 'Insufficient data' : report.momentum > 0 ? 'Positive' : report.momentum < 0 ? 'Negative' : 'Flat'} /><Metric label={report.provisional ? 'Live candles' : 'Confirmed candles'} value={String(report.candleCount)} /></div><p className="mt-4 text-xs leading-relaxed text-ink-3">Support and resistance are the lowest and highest prices across the latest 30 confirmed candles. They are reference zones, not guaranteed reversal points.</p></article>
    </section>

    <AnalysisNewsCalendar symbol={activeSymbol} />

    <section className="rounded-3xl border border-line/15 bg-surface/[.035] p-5 sm:p-6"><div className="flex flex-wrap items-end justify-between gap-2"><div><p className="text-[10px] font-bold uppercase tracking-[.2em] text-accent">Strategy evidence</p><h2 className="mt-1 text-xl font-bold text-ink">Every timeframe, one picture</h2></div><p className="text-xs text-ink-3">16 timeframe readings · confirmed candles for trade signals</p></div>
      <div className="mb-4 rounded-2xl border border-accent/20 bg-accent/[.035] p-4"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-[10px] font-bold uppercase tracking-[.18em] text-accent">Cross-strategy decision check</p><p className="mt-1 text-sm font-semibold text-ink">{activeConfluence?.status.replaceAll('_', ' ') ?? 'WAIT'} · {activeConfluence?.agreementCount ?? 0} agreeing / {activeConfluence?.eligibleCount ?? 0} fresh signals</p></div><span className="text-lg font-black tabular-nums text-ink">{activeConfluence ? activeConfluence.score + '/100' : '—'}</span></div><p className="mt-2 text-xs leading-relaxed text-ink-3">{activeConfluence?.explanation ?? 'No fresh strategy signals are available for this asset. The platform will not infer a direction.'}</p>{strategyConflict && <p className="mt-2 text-xs font-semibold text-amber-300">Recommendation blocked: strategy disagreement must resolve before considering a trade.</p>}</div>
      <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">{report.reads.map((read) => <div key={read.label} className="rounded-xl border border-line/10 bg-surface/[.035] p-3"><div className="flex items-center justify-between"><span className="text-sm font-bold text-ink">{read.label}</span>{read.fresh ? <CheckCircle2 className="h-4 w-4 text-emerald-400" /> : <Clock3 className="h-4 w-4 text-amber-300" />}</div><p className={`mt-2 text-sm font-semibold ${read.bias === 'Bullish' ? 'text-emerald-400' : read.bias === 'Bearish' ? 'text-rose-400' : 'text-ink-3'}`}>{read.bias}</p><p className="mt-1 text-[10px] text-ink-3">{read.fresh ? 'Fresh market read' : 'Unavailable / stale'}</p></div>)}</div>
      <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <Strategy name="SMA / Bollinger crossover" detail="Independent confirmed-candle crossover. The H4 trigger and its own outcome are shown separately from other engines." status={h4Signal ? `H4 ${h4Signal.direction} trigger · ${h4Signal.outcome.status}` : 'No active H4 trigger'} />
        <Strategy name="Multi-timeframe Super Signal" detail="H4-led signal requiring fresh supporting timeframe agreement." status={signal ? `Confirmed · ${signal.agreeing}/${signal.validReads} aligned` : 'Confirmation not complete'} />
        <Strategy name="Break & Retest" detail={latestAssessment('break-retest')?.reason ?? 'Independent confirmed break, retest and rejection scan.'} status={assessmentStatus(latestAssessment('break-retest'))} />
        <Strategy name="Triple Top" detail={latestAssessment('triple-top')?.reason ?? 'Independent three-touch resistance setup; pending orders are not broker executions.'} status={assessmentStatus(latestAssessment('triple-top'))} />
        <Strategy name="Triple Bottom" detail={latestAssessment('triple-bottom')?.reason ?? 'Independent three-touch support setup; pending orders are not broker executions.'} status={assessmentStatus(latestAssessment('triple-bottom'))} />
        <Strategy name="Market Structure SAR" detail={latestAssessment('market-structure-sar')?.reason ?? 'Confirmed M30 swing structure and Parabolic SAR flip.'} status={assessmentStatus(latestAssessment('market-structure-sar'))} />
        <Strategy name="3H Wick Intelligence" detail={latestAssessment('three-hour-wick')?.reason ?? 'H4 wick rejection requires a fresh Unified Signal confirmation.'} status={assessmentStatus(latestAssessment('three-hour-wick'))} />
      </div>
      <p className="mt-4 text-[11px] leading-relaxed text-ink-3">These are live strategy assessments, not verified win rates. Historical performance requires a persisted, candle-by-candle outcome ledger; signal detection alone is not counted as a win or a broker fill.</p>
    </section>
  </main>;
}

function Readiness({ label, ready, detail }: { label: string; ready: boolean; detail: string }) {
  return <div className="flex items-start gap-2"><span className={`mt-0.5 h-2 w-2 shrink-0 rounded-full ${ready ? 'bg-emerald-400' : 'bg-amber-300'}`} /><div className="min-w-0"><p className="font-semibold text-ink">{label}</p><p className="mt-0.5 text-ink-3">{detail}</p></div><span className={`ml-auto text-[9px] font-bold uppercase ${ready ? 'text-emerald-400' : 'text-amber-300'}`}>{ready ? 'Ready' : 'Wait'}</span></div>;
}
function Metric({ label, value }: { label: string; value: string }) {
  return <div className="min-w-0 rounded-xl border border-line/10 bg-surface/[.035] p-3"><p className="text-[10px] font-semibold uppercase tracking-wider text-ink-3">{label}</p><p className="mt-1 break-words text-base font-bold tabular-nums text-ink">{value}</p></div>;
}
function Strategy({ name, detail, status }: { name: string; detail: string; status: string }) {
  return <div className="rounded-xl border border-line/10 bg-surface/[.035] p-4"><div className="flex items-start gap-2"><Activity className="mt-0.5 h-4 w-4 shrink-0 text-accent" /><div><p className="text-sm font-semibold text-ink">{name}</p><p className="mt-1 text-xs leading-relaxed text-ink-3">{detail}</p><p className="mt-2 text-xs font-semibold text-accent">{status}</p></div></div></div>;
}
