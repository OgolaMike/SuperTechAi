import { useEffect, useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Clock3, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import { formatDateTime, formatPrice } from '@/lib/sma';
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
};

const CORE_TIMEFRAMES = ['M30', 'H1', 'H2', 'H3', 'H4', 'H6', 'H8', 'H12', 'D1', 'W1'];
const ANALYSIS_ONLY_TIMEFRAMES = ['S1', 'S5', 'S10', 'S15', 'S30', 'M1', 'M5', 'M15'];

function statesForRecord(record: SuperSignalRecord, states: Record<string, Record<number, TfState>>) {
  return states[record.symbol]?.[1800]?.candles ?? [];
}

function signalKey(signal: Pick<SuperSignal, 'symbol' | 'direction' | 'signalEpoch'>) {
  return `${signal.symbol}|1800|${signal.signalEpoch}|${signal.direction}`;
}

function fromLiveSignal(signal: SuperSignal): SuperSignalRecord {
  return {
    signal_key: signalKey(signal),
    symbol: signal.symbol,
    asset_name: signal.name,
    digits: signal.digits,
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
  prices, loaded, states, onOpenDashboard,
}: Props) {
  const [selectedKey, setSelectedKey] = useState('');
  const latestByTimeframe = useMemo(() => {
    const latest = new Map<string, SignalView>();
    for (const item of timeframeSignals) {
      const key = `${item.symbol}|${item.granularity}`;
      const current = latest.get(key);
      if (!current || item.signal.signalEpoch > current.signal.signalEpoch) latest.set(key, item);
    }
    return [...latest.values()].sort((a, b) => a.granularity - b.granularity || a.symbol.localeCompare(b.symbol));
  }, [timeframeSignals]);

  const allRecords = useMemo(() => {
    const byKey = new Map(records.map((record) => [record.signal_key, record]));
    for (const signal of signals) {
      const live = fromLiveSignal(signal);
      if (!byKey.has(live.signal_key)) byKey.set(live.signal_key, live);
    }
    return [...byKey.values()].sort((a, b) => b.signal_epoch - a.signal_epoch);
  }, [records, signals]);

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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs font-semibold uppercase tracking-[0.16em] text-ink-3">Super Signal history</div>
          <p className="mt-1 text-sm text-ink-2">Select one signal to inspect its entry, 10 core timeframes and lower-timeframe chart-only context and recorded result.</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full border border-line/15 bg-surface/[0.04] px-3 py-1.5 text-xs font-semibold text-ink-2">{allRecords.length} saved</span>
          <button type="button" onClick={onRefreshRecords} aria-label="Refresh Super Signal history" className="flex h-9 w-9 items-center justify-center rounded-xl border border-line/10 bg-surface/[0.03] text-ink-2 hover:text-ink">
            <RefreshCw className={`h-4 w-4 ${recordsLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {recordsError && <div className="rounded-xl border border-down/30 bg-down/10 px-4 py-3 text-sm text-down">History could not sync: {recordsError}</div>}

      {allRecords.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-line/10 bg-surface/[0.03] px-6 py-12 text-center">
          <Sparkles className="h-6 w-6 text-accent" />
          <h3 className="text-lg font-semibold text-ink">No Super Signal recorded yet</h3>
          <p className="max-w-md text-sm text-ink-2">When the H4 primary signal has fresh readings from all 10 M30+ core timeframes, at least eight of its nine supporting frames agree, and none points the other way, the signal is saved for outcome tracking. All intervals below M30 remain chart-only and never gate the signal.</p>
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
                        <span className="text-[11px] font-semibold text-accent">{record.reads.filter((item) => CORE_TIMEFRAMES.includes(item.label) && item.valid && item.agrees).length}/10 CORE</span><span className="rounded-md border border-up/25 bg-up/10 px-2 py-1 text-[11px] font-black text-up">{record.grade_percent == null ? '—' : `${record.grade_percent}%`}</span>
                        <OutcomeBadge status={record.status} closed={record.closed} />
                      </div>
                      <div className="mt-2 flex items-center gap-1.5 text-[11px] text-ink-3"><Clock3 className="h-3 w-3" />{formatDateTime(record.signal_epoch)}</div>
                    </button>
                    {isSelected && chartCandles.length > 0 && (
                      <div className="min-w-0 overflow-hidden rounded-xl border border-accent/25 bg-surface/[0.025] p-2">
                        <SignalChartSnapshot candles={chartCandles} livePrice={prices[record.symbol]} levels={{ entry: record.entry, stopLoss: record.stop_loss, tp1: record.tp1, tp2: record.tp2, tp3: record.tp3, mean: record.band_mean, deviation: record.band_deviation }} signalEpoch={record.signal_epoch} direction={record.direction} timeframe="M30" digits={record.digits} assetName={record.asset_name} symbol={record.symbol} anchorId={`super-signal-chart-${encodeURIComponent(record.symbol)}-${record.signal_epoch}-${record.direction}`} targetHitEpochs={{ tp1: record.tp1_hit_epoch, tp2: record.tp2_hit_epoch, tp3: record.tp3_hit_epoch }} />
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

      {selected && <button type="button" onClick={() => onOpenDashboard(selected.symbol, 14400)} className="rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-canvas">VIEW ON DASHBOARD</button>}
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
          <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-ink-3">Selected Super Signal · 10 M30+ core · lower intervals chart-only</div>
          <h3 className="mt-1 break-words text-xl font-bold text-ink">{record.asset_name}</h3>
          <p className="text-sm text-ink-3">{record.symbol} · M30 trigger</p>
        </div>
        <span className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-black ${isBuy ? 'border-up/30 bg-up/10 text-up' : 'border-down/30 bg-down/10 text-down'}`}><DirectionIcon className="h-4 w-4" />{record.direction}</span>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/25 bg-accent/[0.06] p-3">
        <div><div className="text-[10px] font-bold uppercase tracking-wider text-ink-3">Signal fired</div><div className="mt-1 text-sm font-semibold text-ink">{formatDateTime(record.signal_epoch)}</div></div>
        <div className="text-right"><div className="text-[10px] font-bold uppercase tracking-wider text-ink-3">Recorded outcome</div><div className="mt-1"><OutcomeBadge status={record.status} closed={record.closed} /></div></div>
      </div>

      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><div className="text-xs font-bold uppercase tracking-wider text-ink-3">Core confirmation · {record.reads.filter((item) => CORE_TIMEFRAMES.includes(item.label) && item.valid && item.agrees).length}/10 agree</div><span className="rounded-lg border border-up/25 bg-up/10 px-3 py-1.5 text-sm font-black text-up">{record.grade_percent == null ? 'Grade unavailable for this older record' : `${record.grade_percent}% · ${record.confirmation_timeframe} completed alignment`}</span></div>
        <div className="grid grid-cols-5 gap-2 sm:grid-cols-7">
          {CORE_TIMEFRAMES.map((timeframe) => {
            const read = record.reads.find((item) => item.label === timeframe);
            const agrees = read?.agrees === true;
            const neutral = read?.valid === true && read.bias === 'Neutral';
            const label = !read?.valid ? '—' : agrees ? '✓' : neutral ? 'N' : '!';
            return <div key={timeframe} title={`${timeframe}: ${!read?.valid ? 'No data' : agrees ? 'Supports direction' : neutral ? 'Neutral' : 'Opposes direction'}`} className={`rounded-lg border px-1.5 py-2 text-center ${agrees ? 'border-up/25 bg-up/10 text-up' : neutral ? 'border-amber-400/25 bg-amber-400/10 text-amber-300' : 'border-line/10 bg-surface/[0.03] text-ink-3'}`}>
              <div className="text-[10px] font-bold">{timeframe}</div>
              <div className="mt-1 flex justify-center text-[10px] font-black">{label}</div>
            </div>;
          })}
        </div>
        <div className="mt-3 rounded-xl border border-accent/20 bg-accent/[0.04] p-3">
          <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-accent">Lower-timeframe charts · analysis only</div>
          <div className="grid grid-cols-2 gap-2">
            {ANALYSIS_ONLY_TIMEFRAMES.map((timeframe) => {
              const label = 'Chart only';
              return <div key={timeframe} className="flex items-center justify-between gap-2 rounded-lg border border-line/10 bg-surface/[0.03] px-3 py-2">
                <span className="text-xs font-bold text-ink">{timeframe}</span>
                <span className="text-[11px] font-semibold text-ink-3">{label}</span>
              </div>;
            })}
          </div>
          <p className="mt-2 text-[10px] leading-relaxed text-ink-3">Every interval below M30 is chart-only. None contributes to H4 confirmation or the 10-timeframe core grade.</p>
        </div>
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
