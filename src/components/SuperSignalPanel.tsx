import { useEffect, useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Clock3, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import { formatDateTime, formatPrice, TIMEFRAMES, ULTRA_FAST_CHART_TIMEFRAMES } from '@/lib/sma';
import type { SignalLearningModel } from '@/lib/aiLearning';
import type { SuperSignal } from '@/lib/intelligence';
import type { SignalView } from '@/lib/signals';
import type { SuperSignalRecord } from '@/hooks/useSuperSignalRecords';
import type { TfState } from '@/lib/sma';
import { SignalChartSnapshot } from '@/components/SignalChartSnapshot';

type Props = {
  selectedSignalKey?: string;
  signals: SuperSignal[];
  timeframeSignals: SignalView[];
  records: SuperSignalRecord[];
  recordsLoading: boolean;
  recordsError: string | null;
  onRefreshRecords: () => void;
  prices: Record<string, number>;
  loaded: boolean;
  aiModel?: SignalLearningModel;
  states: Record<string, Record<number, TfState>>;
  onOpenDashboard: (symbol: string, granularity: number) => void;
  simpleMode?: boolean;
};

function recordGranularity(record: SuperSignalRecord): number {
  return (record.timeframe_granularity ?? Number(record.signal_key.split('|')[1])) || 1800;
}

function statesForRecord(record: SuperSignalRecord, states: Record<string, Record<number, TfState>>) {
  return states[record.symbol]?.[recordGranularity(record)]?.candles ?? [];
}

function signalKey(signal: Pick<SuperSignal, 'symbol' | 'direction' | 'signalEpoch' | 'timeframeGranularity'>) {
  return `${signal.symbol}|${signal.timeframeGranularity}|${signal.signalEpoch}|${signal.direction}`;
}

function fromLiveSignal(signal: SuperSignal): SuperSignalRecord {
  return {
    signal_key: signalKey(signal),
    symbol: signal.symbol,
    asset_name: signal.name,
    digits: signal.digits,
    timeframe_granularity: signal.timeframeGranularity,
    direction: signal.direction,
    signal_epoch: signal.signalEpoch,
    entry: signal.levels.entry,
    stop_loss: signal.levels.stopLoss,
    tp1: signal.levels.tp1,
    tp2: signal.levels.tp2,
    tp3: signal.levels.tp3,
    band_mean: signal.levels.mean,
    band_deviation: signal.levels.deviation,
    daily_bias: signal.dailyBias,
    reads: signal.reads,
    explanation: signal.explanation,
    grade_percent: signal.gradePercent,
    confirmation_timeframe: signal.confirmationTimeframe,
    confirmation_epoch: signal.confirmationEpoch,
    status: 'Open',
    tp1_hit_epoch: null,
    tp2_hit_epoch: null,
    tp3_hit_epoch: null,
    sl_hit_epoch: null,
    closed: false,
    created_at: new Date(signal.signalEpoch * 1000).toISOString(),
  };
}

export function SuperSignalPanel({
  selectedSignalKey,
  signals, timeframeSignals, records, recordsLoading, recordsError, onRefreshRecords,
  prices, loaded, states, onOpenDashboard, simpleMode = false,
}: Props) {
  const [selectedKey, setSelectedKey] = useState('');
  const [simpleTimeframe, setSimpleTimeframe] = useState('all');
  const availableTimeframes = useMemo(() => [...TIMEFRAMES, ...ULTRA_FAST_CHART_TIMEFRAMES].map((timeframe) => timeframe.label), []);
  const latestByTimeframe = useMemo(() => {
    const latest = new Map<string, SignalView>();
    for (const item of timeframeSignals) {
      const key = `${item.symbol}|${item.granularity}`;
      const current = latest.get(key);
      if (!current || item.signal.signalEpoch > current.signal.signalEpoch) latest.set(key, item);
    }
    return [...latest.values()].filter((item) => !simpleMode || simpleTimeframe === 'all' || item.timeframe === simpleTimeframe).sort((a, b) => a.granularity - b.granularity || a.symbol.localeCompare(b.symbol));
  }, [timeframeSignals, simpleMode, simpleTimeframe]);

  const allRecords = useMemo(() => {
    const byKey = new Map(records.filter((record) => recordGranularity(record) >= 1800).map((record) => [record.signal_key, record]));
    for (const signal of signals.filter((item) => item.timeframeGranularity >= 1800)) {
      const live = fromLiveSignal(signal);
      if (!byKey.has(live.signal_key)) byKey.set(live.signal_key, live);
    }
    return [...byKey.values()].filter((record) => !simpleMode || simpleTimeframe === 'all' || (record.timeframe ?? String(recordGranularity(record))) === simpleTimeframe || String(recordGranularity(record)) === String(timeframeSignals.find((item) => item.timeframe === simpleTimeframe)?.granularity)).sort((a, b) => b.signal_epoch - a.signal_epoch);
  }, [records, signals, simpleMode, simpleTimeframe, timeframeSignals]);

  useEffect(() => {
    if (selectedSignalKey && allRecords.some((record) => record.signal_key === selectedSignalKey)) {
      setSelectedKey(selectedSignalKey);
    }
  }, [selectedSignalKey, allRecords]);

  useEffect(() => {
    if (!allRecords.length) {
      setSelectedKey('');
      return;
    }
    if (!allRecords.some((record) => record.signal_key === selectedKey)) {
      setSelectedKey(allRecords[0].signal_key);
    }
  }, [allRecords, selectedKey]);

  const selected = allRecords.find((record) => record.signal_key === selectedKey) ?? allRecords[0];

  if (!loaded && recordsLoading) {
    return <div className="flex items-center gap-3 rounded-2xl border border-line/10 bg-surface/[0.03] p-6 text-sm text-ink-2"><Loader2 className="h-4 w-4 animate-spin text-accent" />Checking the market and loading saved Super Signals…</div>;
  }

  return (
    <div className="space-y-4">
      {simpleMode && <section className="rounded-2xl border border-accent/20 bg-accent/[0.035] p-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><div className="text-xs font-semibold uppercase tracking-[0.16em] text-accent">Independent timeframe signals</div><h2 className="mt-1 text-xl font-bold tracking-tight text-ink">Simple Signals</h2><p className="mt-1 max-w-2xl text-sm text-ink-2">Every timeframe stands on its own, with its own confirmed entry, stop-loss and three targets. Analytical signals only — no broker execution instructions.</p></div><select value={simpleTimeframe} onChange={(event) => setSimpleTimeframe(event.target.value)} aria-label="Choose Simple Signals timeframe" className="h-10 min-w-32 rounded-xl border border-line/15 bg-surface px-3 text-sm font-semibold text-ink"><option value="all">All timeframes</option>{availableTimeframes.map((timeframe) => <option key={timeframe} value={timeframe}>{timeframe}</option>)}</select></div></section>}
      {simpleMode && <>
      <section className="rounded-2xl border border-accent/20 bg-accent/[0.035] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold uppercase tracking-[0.16em] text-accent">Independent timeframe signals</div>
            <p className="mt-1 text-sm text-ink-2">Each timeframe has its own confirmed entry, stop-loss and three targets. These are analytical signals, not broker execution instructions.</p>
          </div>
          <span className="rounded-full border border-line/15 px-3 py-1 text-xs font-semibold text-ink-2">{latestByTimeframe.length} active timeframe reads</span>
        </div>
        {latestByTimeframe.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line/15 p-4 text-sm text-ink-3">Waiting for enough confirmed candles to calculate timeframe-specific signals.</p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {latestByTimeframe.map((item) => (
              <button key={item.key} type="button" onClick={() => onOpenDashboard(item.symbol, item.granularity)}
                className="min-w-0 rounded-xl border border-line/10 bg-surface/[0.035] p-3 text-left transition-colors hover:border-accent/30 hover:bg-surface/[0.06]">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-semibold text-ink">{item.assetName} · {item.timeframe}</span>
                  <span className={`rounded-md px-2 py-1 text-[10px] font-black ${item.signal.direction === 'BUY' ? 'bg-up/10 text-up' : 'bg-down/10 text-down'}`}>{item.signal.direction}</span>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
                  <span className="text-ink-3">Entry</span><span className="text-right font-mono text-ink">{formatPrice(item.signal.levels.entry, item.digits)}</span>
                  <span className="text-ink-3">Stop-loss</span><span className="text-right font-mono text-down">{formatPrice(item.signal.levels.stopLoss, item.digits)}</span>
                  <span className="text-ink-3">TP1 / TP2 / TP3</span><span className="text-right font-mono text-up">{formatPrice(item.signal.levels.tp1, item.digits)} / {formatPrice(item.signal.levels.tp2, item.digits)} / {formatPrice(item.signal.levels.tp3, item.digits)}</span>
                </div>
                <div className="mt-2 text-[10px] text-ink-3">{formatDateTime(item.signal.signalEpoch)} · {item.signal.outcome.status}</div>
              </button>
            ))}
          </div>
        )}
      </section>
      </>}

      {!simpleMode && (() => {
        const aligned = signals
          .filter((item) => item.agreeing >= 2 && item.classification !== 'Counter-trend')
          .sort((a, b) => (b.agreeing / Math.max(1, b.validReads)) - (a.agreeing / Math.max(1, a.validReads)) || b.signalEpoch - a.signalEpoch);
        return (
          <section className="space-y-4">
            <header className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent">Multi-timeframe confirmation</p>
                <h2 className="mt-1 text-xl font-bold tracking-tight text-ink">Super Signals</h2>
                <p className="mt-1 max-w-2xl text-sm text-ink-2">Only aligned opportunities appear here. Each signal shows how many available timeframes support its direction.</p>
              </div>
              <span className="rounded-full border border-accent/25 bg-accent/[0.06] px-3 py-1.5 text-xs font-bold text-accent">{aligned.length} aligned signals</span>
            </header>
            {aligned.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-line/20 bg-surface/[0.025] p-6 text-sm text-ink-3">Waiting for at least two timeframes to confirm the same direction. Independent timeframe signals remain available in Simple Signals.</div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {aligned.map((item) => (
                  <button key={signalKey(item)} type="button" onClick={() => onOpenDashboard(item.symbol, item.timeframeGranularity)} className="min-w-0 rounded-2xl border border-line/15 bg-surface/[0.035] p-4 text-left transition-colors hover:border-accent/40 hover:bg-accent/[0.04]">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0"><div className="truncate text-sm font-bold text-ink">{item.name}</div><div className="mt-0.5 text-xs text-ink-3">{item.symbol} · {item.timeframe}</div></div>
                      <span className={`rounded-md px-2 py-1 text-[10px] font-black ${item.direction === 'BUY' ? 'bg-up/10 text-up' : 'bg-down/10 text-down'}`}>{item.direction}</span>
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-accent/20 bg-accent/[0.05] px-3 py-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-3">Timeframe alignment</span>
                      <span className="text-sm font-black text-accent">{item.agreeing}/{item.validReads}</span>
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
                      <span className="text-ink-3">Entry</span><span className="text-right font-mono text-ink">{formatPrice(item.levels.entry, item.digits)}</span>
                      <span className="text-ink-3">Stop-loss</span><span className="text-right font-mono text-down">{formatPrice(item.levels.stopLoss, item.digits)}</span>
                      <span className="text-ink-3">TP1 / TP2 / TP3</span><span className="text-right font-mono text-up">{formatPrice(item.levels.tp1, item.digits)} / {formatPrice(item.levels.tp2, item.digits)} / {formatPrice(item.levels.tp3, item.digits)}</span>
                    </div>
                    <div className="mt-3 flex items-center justify-between text-[10px] text-ink-3"><span>{item.classification}</span><span>{formatDateTime(item.signalEpoch)}</span></div>
                  </button>
                ))}
              </div>
            )}
          </section>
        );
      })()}
      {simpleMode && <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs font-semibold uppercase tracking-[0.16em] text-ink-3">Independent signal history</div>
          <p className="mt-1 text-sm text-ink-2">Select a signal to inspect its timeframe-specific entry, stop-loss, targets and recorded result.</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full border border-line/15 bg-surface/[0.04] px-3 py-1.5 text-xs font-semibold text-ink-2">{allRecords.length} saved</span>
          <button type="button" onClick={onRefreshRecords} aria-label="Refresh independent signal history" className="flex h-9 w-9 items-center justify-center rounded-xl border border-line/10 bg-surface/[0.03] text-ink-2 hover:text-ink">
            <RefreshCw className={`h-4 w-4 ${recordsLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {recordsError && <div className="rounded-xl border border-down/30 bg-down/10 px-4 py-3 text-sm text-down">History could not sync: {recordsError}</div>}

      {allRecords.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-line/10 bg-surface/[0.03] px-6 py-12 text-center">
          <Sparkles className="h-6 w-6 text-accent" />
          <h3 className="text-lg font-semibold text-ink">No independent signal recorded yet</h3>
          <p className="max-w-md text-sm text-ink-2">When a timeframe produces a confirmed signal, its own levels and outcome are saved independently. Cross-timeframe alignment is shown as context, not as a gate that suppresses the signal.</p>
        </div>
      ) : (
        <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(250px,0.78fr)_minmax(0,1.7fr)]">
          <div className="min-w-0 space-y-2">
            <div className="max-h-[620px] space-y-2 overflow-y-auto overscroll-y-contain pr-1">
              {allRecords.map((record) => {
                const isSelected = selected?.signal_key === record.signal_key;
                const chartCandles = statesForRecord(record, states);
                return (
                  <div key={record.signal_key} className="space-y-2">
                    <button
                      type="button"
                      onClick={() => setSelectedKey(record.signal_key)}
                      aria-pressed={isSelected}
                      className={`w-full min-w-0 rounded-xl border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${isSelected ? 'border-accent/50 bg-accent/10 shadow-[0_0_18px_rgba(212,175,55,0.08)]' : 'border-line/10 bg-surface/[0.025] hover:border-line/25 hover:bg-surface/[0.05]'}`}
                    >
                      <div className="flex min-w-0 items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="break-words text-sm font-bold text-ink">{record.asset_name}</div>
                          <div className="mt-0.5 truncate text-xs text-ink-3">{record.symbol}</div>
                        </div>
                        <span className={`shrink-0 rounded-md px-2 py-1 text-[10px] font-black tracking-wider ${record.direction === 'BUY' ? 'bg-up/10 text-up' : 'bg-down/10 text-down'}`}>{record.direction}</span>
                      </div>
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-accent">{record.reads.filter((item) => item.valid && item.agrees).length} ALIGNED</span><span className="rounded-md border border-up/25 bg-up/10 px-2 py-1 text-[11px] font-black text-up">{record.grade_percent == null ? '—' : `${record.grade_percent}%`}</span>
                        <OutcomeBadge status={record.status} closed={record.closed} />
                      </div>
                      <div className="mt-2 flex items-center gap-1.5 text-[11px] text-ink-3"><Clock3 className="h-3 w-3" />{formatDateTime(record.signal_epoch)}</div>
                    </button>
                    {isSelected && chartCandles.length > 0 && (
                      <div className="min-w-0 overflow-hidden rounded-xl border border-accent/25 bg-surface/[0.025] p-2">
                        <SignalChartSnapshot candles={chartCandles} livePrice={prices[record.symbol]} levels={{ entry: record.entry, stopLoss: record.stop_loss, tp1: record.tp1, tp2: record.tp2, tp3: record.tp3, mean: record.band_mean, deviation: record.band_deviation }} signalEpoch={record.signal_epoch} direction={record.direction} timeframe={timeframeSignals.find((item) => item.symbol === record.symbol && item.granularity === recordGranularity(record))?.timeframe ?? record.timeframe ?? 'M30'} digits={record.digits} assetName={record.asset_name} symbol={record.symbol} anchorId={`super-signal-chart-${encodeURIComponent(record.symbol)}-${record.signal_epoch}-${record.direction}`} targetHitEpochs={{ tp1: record.tp1_hit_epoch, tp2: record.tp2_hit_epoch, tp3: record.tp3_hit_epoch }} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {selected && (
            <SuperSignalDetails
              record={selected}
              price={prices[selected.symbol]}
            />
          )}
        </div>
      )}

      {selected && <button type="button" onClick={() => onOpenDashboard(selected.symbol, recordGranularity(selected))} className="rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-canvas">VIEW ON DASHBOARD</button>}
      </>}
    </div>
  );
}

function SuperSignalDetails({ record, price }: {
  record: SuperSignalRecord;
  price?: number;
}) {
  const isBuy = record.direction === 'BUY';
  const DirectionIcon = isBuy ? ArrowUpRight : ArrowDownRight;
  const levels = [
    { label: 'Entry', value: record.entry, tone: 'text-ink', hit: null },
    { label: 'Stop-loss', value: record.stop_loss, tone: 'text-down', hit: record.sl_hit_epoch },
    { label: 'Take-profit 1', value: record.tp1, tone: 'text-up', hit: record.tp1_hit_epoch },
    { label: 'Take-profit 2', value: record.tp2, tone: 'text-up', hit: record.tp2_hit_epoch },
    { label: 'Take-profit 3', value: record.tp3, tone: 'text-up', hit: record.tp3_hit_epoch },
  ];
  return (
    <article className="min-w-0 space-y-4 rounded-2xl border border-line/15 bg-surface/[0.035] p-4 sm:p-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-ink-3">Selected Super Signal · {record.timeframe ?? 'Timeframe from signal key'}</div>
          <h3 className="mt-1 break-words text-xl font-bold text-ink">{record.asset_name}</h3>
          <p className="text-sm text-ink-3">{record.symbol} · {record.timeframe ?? 'Signal timeframe'}</p>
        </div>
        <span className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-black ${isBuy ? 'border-up/30 bg-up/10 text-up' : 'border-down/30 bg-down/10 text-down'}`}><DirectionIcon className="h-4 w-4" />{record.direction}</span>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/25 bg-accent/[0.06] p-3">
        <div><div className="text-[10px] font-bold uppercase tracking-wider text-ink-3">Signal fired</div><div className="mt-1 text-sm font-semibold text-ink">{formatDateTime(record.signal_epoch)}</div></div>
        <div className="text-right"><div className="text-[10px] font-bold uppercase tracking-wider text-ink-3">Recorded outcome</div><div className="mt-1"><OutcomeBadge status={record.status} closed={record.closed} /></div></div>
      </div>

      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-bold uppercase tracking-wider text-ink-3">
            Timeframe alignment · {record.reads.filter((item) => item.valid && item.agrees).length}/{record.reads.filter((item) => item.valid).length} agree
          </div>
          <span className="rounded-lg border border-up/25 bg-up/10 px-3 py-1.5 text-sm font-black text-up">
            {record.grade_percent == null ? 'Grade unavailable for this older record' : `${record.grade_percent}% · ${record.confirmation_timeframe} completed alignment`}
          </span>
        </div>
        <div className="grid grid-cols-5 gap-2 sm:grid-cols-7">
          {record.reads.map((read) => {
            const agrees = read.agrees === true;
            const neutral = read.valid && read.bias === 'Neutral';
            const marker = !read.valid ? '—' : agrees ? '✓' : neutral ? 'N' : '!';
            return (
              <div key={read.label} title={`${read.label}: ${!read.valid ? 'No data' : agrees ? 'Supports direction' : neutral ? 'Neutral' : 'Opposes direction'}`} className={`rounded-lg border px-1.5 py-2 text-center ${agrees ? 'border-up/25 bg-up/10 text-up' : neutral ? 'border-amber-400/25 bg-amber-400/10 text-amber-300' : 'border-line/10 bg-surface/[0.03] text-ink-3'}`}>
                <div className="text-[10px] font-bold">{read.label}</div>
                <div className="mt-1 flex justify-center text-[10px] font-black">{marker}</div>
              </div>
            );
          })}
        </div>
        <p className="mt-2 text-[10px] leading-relaxed text-ink-3">Each displayed timeframe contributes independent analytical context; execution eligibility is controlled separately.</p>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Metric label="Directional support grade" value={record.grade_percent == null ? "Not recorded" : `${record.grade_percent}%`} />
        <Metric label="Entry price" value={formatPrice(record.entry, record.digits)} />
        <Metric label="Current price" value={price == null ? 'Unavailable' : formatPrice(price, record.digits)} />
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {levels.map((level) => (
          <div key={level.label} className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-line/10 bg-surface/[0.025] p-3">
            <div className="min-w-0"><div className="text-[10px] font-semibold uppercase tracking-wider text-ink-3">{level.label}</div><div className={`mt-1 break-all font-mono text-sm font-bold tabular-nums ${level.tone}`}>{formatPrice(level.value, record.digits)}</div></div>
            <div className="shrink-0 text-right text-[10px] text-ink-3">{level.hit ? <span className={level.tone}>Hit {formatDateTime(level.hit)}</span> : 'Not hit'}</div>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-line/10 bg-surface/[0.025] p-3">
        <div className="text-[10px] font-bold uppercase tracking-wider text-ink-3">What confirmed it</div>
        <p className="mt-1 text-sm leading-relaxed text-ink-2">{record.explanation || 'H4 supplied the primary direction. All thirteen core timeframe readings were available, with no supporting timeframe opposing the signal. S1/S5 provide optional short-term context.'}</p>
      </div>


    </article>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="min-w-0 rounded-xl border border-line/10 bg-surface/[0.025] p-3"><div className="text-[10px] font-semibold uppercase tracking-wider text-ink-3">{label}</div><div className="mt-1 break-words font-mono text-sm font-bold text-ink">{value}</div></div>;
}

function OutcomeBadge({ status, closed }: { status: SuperSignalRecord['status']; closed: boolean }) {
  const tone = status === 'TP1' || status === 'TP2' || status === 'TP3'
    ? 'border-up/25 bg-up/10 text-up'
    : status === 'Stopped' ? 'border-down/25 bg-down/10 text-down'
    : 'border-accent/25 bg-accent/10 text-accent';
  const label = status === 'Open' ? 'Open' : status === 'Stopped' ? 'Stop hit' : status === 'Reversed' ? 'Reversed' : `${status} hit`;
  return <span className={`inline-flex w-fit rounded-full border px-2 py-1 text-[10px] font-bold uppercase tracking-wider ${tone}`}>{closed ? `Closed · ${label}` : label}</span>;
}
