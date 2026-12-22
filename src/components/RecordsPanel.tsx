import { useEffect, useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Check, Clock3, Loader2, RefreshCw, ChartCandlestick, Target } from 'lucide-react';
import { fetchSignalRecords, isSimpleSignalRecordRow, type SignalRecordRow } from '@/lib/signalRecords';
import { formatDateTime, formatPrice } from '@/lib/sma';

type Filter = 'all' | 'open' | 'closed';
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All signals' },
  { id: 'open', label: 'Running' },
  { id: 'closed', label: 'Completed' },
];
type Props = { version: number; onOpenDashboard: (symbol: string, granularity: number) => void };
type LoadState = { rows: SignalRecordRow[]; error: string | null; loading: boolean };

export function RecordsPanel({ version, onOpenDashboard }: Props) {
  const [filter, setFilter] = useState<Filter>('all');
  const [state, setState] = useState<LoadState>({ rows: [], error: null, loading: true });
  const [reloadKey, setReloadKey] = useState(0);
  const [timeframe, setTimeframe] = useState('all');

  useEffect(() => {
    let cancelled = false;
    setState((previous) => ({ ...previous, loading: true }));
    fetchSignalRecords()
      .then((rows) => {
        if (!cancelled) setState({ rows: rows.filter(isSimpleSignalRecordRow), error: null, loading: false });
      })
      .catch((error: Error) => {
        if (!cancelled) setState((previous) => ({ rows: previous.rows, error: error.message, loading: false }));
      });
    return () => { cancelled = true; };
  }, [version, reloadKey]);

  const timeframes = useMemo(() => [...new Set(state.rows.map((row) => row.timeframe).filter(Boolean))].sort((a, b) => (state.rows.find((row) => row.timeframe === a)?.timeframe_granularity ?? 0) - (state.rows.find((row) => row.timeframe === b)?.timeframe_granularity ?? 0)), [state.rows]);
  const visible = useMemo(() => state.rows.filter((row) =>
    (timeframe === 'all' || row.timeframe === timeframe) && (filter === 'all' ? true : filter === 'open' ? !row.closed : row.closed),
  ), [state.rows, filter, timeframe]);
  const running = state.rows.filter((row) => !row.closed).length;
  const completed = state.rows.length - running;

  return (
    <section className="mt-8 space-y-5">
      <header className="rounded-2xl border border-accent/20 bg-gradient-to-br from-accent/[0.09] via-surface/[0.035] to-surface/[0.02] p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-accent"><ChartCandlestick className="h-4 w-4" /> Simple Signals</div>
            <h2 className="mt-2 text-xl font-semibold tracking-tight text-ink sm:text-2xl">Clear signal history. Key levels at a glance.</h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-2">The same independent timeframe signal workspace as Super Signals, focused on one selected timeframe at a time. Open any signal on the dashboard to inspect its live chart and analysis.</p>
          </div>
          <button type="button" onClick={() => setReloadKey((value) => value + 1)} aria-label="Refresh Simple Signals"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line/15 bg-surface/[0.05] text-ink-2 transition-colors hover:border-accent/30 hover:text-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/50">
            <RefreshCw className={`h-4 w-4 ${state.loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2">
          <Summary label="Saved signals" value={state.rows.length} />
          <Summary label="Running" value={running} />
          <Summary label="Completed" value={completed} />
        </div>
        <div className="mt-3 flex items-center gap-2 text-[11px] text-ink-3"><Clock3 className="h-3.5 w-3.5" /> M5+ only · select a timeframe, then open any signal on the dashboard</div>
      </header>

      <div className="rounded-2xl border border-accent/20 bg-accent/[0.035] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div><div className="text-xs font-semibold uppercase tracking-[0.16em] text-accent">Independent timeframe signals</div><p className="mt-1 text-sm text-ink-2">Choose a single interval to review its own confirmed entries, stop-loss and targets.</p></div><span className="rounded-full border border-line/15 px-3 py-1 text-xs font-semibold text-ink-2">{timeframes.length} timeframes</span></div>
        <div className="flex flex-wrap gap-2"><button type="button" onClick={() => setTimeframe('all')} className={'rounded-lg border px-3 py-2 text-xs font-semibold ' + (timeframe === 'all' ? 'border-accent/50 bg-accent/15 text-accent' : 'border-line/15 text-ink-2')}>All</button>{timeframes.map((item) => <button key={item} type="button" onClick={() => setTimeframe(item)} className={'rounded-lg border px-3 py-2 text-xs font-semibold ' + (timeframe === item ? 'border-accent/50 bg-accent/15 text-accent' : 'border-line/15 text-ink-2')}>{item}</button>)}</div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-ink">Recorded signals</h3>
          <p className="mt-0.5 text-xs text-ink-3">Levels are preserved from when each signal was confirmed.</p>
        </div>
        <div role="tablist" aria-label="Filter signals" className="inline-flex max-w-full rounded-xl border border-line/10 bg-surface/[0.03] p-1">
          {FILTERS.map((item) => (
            <button key={item.id} type="button" role="tab" aria-selected={filter === item.id}
              onClick={() => setFilter(item.id)}
              className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${filter === item.id ? 'bg-accent/15 text-accent shadow-sm' : 'text-ink-2 hover:text-ink'}`}>
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {state.error && <div className="rounded-xl border border-down/30 bg-down/10 px-4 py-3 text-sm text-down">Signals could not be loaded: {state.error}</div>}
      {state.loading && state.rows.length === 0 ? (
        <div className="flex items-center gap-3 rounded-2xl border border-line/10 bg-surface/[0.03] p-6 text-sm text-ink-2"><Loader2 className="h-4 w-4 animate-spin text-accent" />Loading Simple Signals…</div>
      ) : visible.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line/15 bg-surface/[0.025] px-6 py-12 text-center">
          <Target className="mx-auto h-7 w-7 text-accent/70" />
          <h3 className="mt-3 text-base font-semibold text-ink">No {filter === 'all' ? '' : filter === 'open' ? 'running ' : 'completed '}M5+ signals yet</h3>
          <p className="mx-auto mt-1 max-w-md text-sm text-ink-3">When a confirmed signal forms on M5 or a higher timeframe, it will appear here with its own fixed levels and outcome.</p>
        </div>
      ) : (
        <div className="grid gap-3">
          {visible.map((row) => <SignalRecordCard key={row.signal_key} row={row} onClick={() => onOpenDashboard(row.symbol, row.timeframe_granularity ?? (Number(row.signal_key.split('|')[1]) || 1800))} />)}
        </div>
      )}
      <p className="text-[11px] leading-relaxed text-ink-3">Simple Signals are analytical records, not guarantees or automatic broker instructions. Like Super Signals, every signal is clickable and opens the matching asset and timeframe on the dashboard.</p>
    </section>
  );
}

function Summary({ label, value }: { label: string; value: number }) {
  return <div className="rounded-xl border border-line/10 bg-surface/[0.04] px-3 py-2.5"><div className="text-[10px] font-semibold uppercase tracking-wider text-ink-3">{label}</div><div className="mt-1 text-xl font-bold tabular-nums text-ink">{value}</div></div>;
}

function SignalRecordCard({ row, onClick }: { row: SignalRecordRow; onClick: () => void }) {
  const isBuy = row.direction === 'BUY';
  const DirectionIcon = isBuy ? ArrowUpRight : ArrowDownRight;
  const levels = [
    { label: 'Entry', value: row.entry, hit: null as number | null, tone: 'text-ink' },
    { label: 'Stop-loss', value: row.stop_loss, hit: row.sl_hit_epoch, tone: 'text-down' },
    { label: 'TP1', value: row.tp1, hit: row.tp1_hit_epoch, tone: 'text-up' },
    { label: 'TP2', value: row.tp2, hit: row.tp2_hit_epoch, tone: 'text-up' },
    { label: 'TP3', value: row.tp3, hit: row.tp3_hit_epoch, tone: 'text-up' },
  ];
  return (
    <button type="button" onClick={onClick} className="block w-full min-w-0 overflow-hidden rounded-2xl border border-line/15 bg-surface/[0.035] p-4 text-left transition-all hover:border-accent/35 hover:bg-surface/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="min-w-0">
          <h4 className="break-words text-sm font-bold text-ink">{row.asset_name}</h4>
          <p className="mt-0.5 truncate text-xs text-ink-3">{row.symbol} · {row.timeframe} · {formatDateTime(row.signal_epoch)}</p>
        </div>
        <div className={`flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-black ${isBuy ? 'border-up/25 bg-up/10 text-up' : 'border-down/25 bg-down/10 text-down'}`}><DirectionIcon className="h-4 w-4" />{row.direction}</div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {levels.map((level) => (
          <div key={level.label} className="min-w-0 rounded-xl border border-line/10 bg-surface/[0.025] px-3 py-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-ink-3">{level.label}</div>
            <div className={`mt-1 break-all font-mono text-sm font-bold tabular-nums ${level.tone}`}>{formatPrice(level.value, row.digits)}</div>
            {level.hit !== null && <div className={`mt-1 flex items-center gap-1 text-[10px] ${level.tone}`}><Check className="h-3 w-3" />Hit {formatDateTime(level.hit)}</div>}
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line/10 pt-3">
        <span className={`rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${row.status === 'TP1' || row.status === 'TP2' || row.status === 'TP3' ? 'border-up/25 bg-up/10 text-up' : row.status === 'Stopped' ? 'border-down/25 bg-down/10 text-down' : 'border-accent/25 bg-accent/10 text-accent'}`}>{row.status === 'Open' ? 'Running' : row.status === 'Stopped' ? 'Stopped' : `${row.status} reached`}</span>
        <span className="text-[10px] font-semibold text-accent">OPEN ON DASHBOARD →</span>
        <span className="text-[10px] text-ink-3">{row.closed ? 'Completed' : 'In progress'}</span>
      </div>
    </button>
  );
}
