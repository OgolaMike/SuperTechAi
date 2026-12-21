import { useMemo } from 'react';
import { Activity, CheckCircle2, Clock3, ShieldAlert, Target, TrendingDown, TrendingUp } from 'lucide-react';
import type { SignalRecordRow } from '@/lib/signalRecords';

type Props = { records: SignalRecordRow[]; loading?: boolean };
const dateLabel = (epoch: number) => new Date(epoch * 1000).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

function Metric({ label, value, detail, icon: Icon }: { label: string; value: string; detail: string; icon: typeof Activity }) {
  return <article className="rounded-2xl border border-line/15 bg-surface/[.04] p-4">
    <div className="flex items-center justify-between gap-2"><p className="text-xs font-medium text-ink-2">{label}</p><Icon className="h-4 w-4 text-accent" /></div>
    <p className="mt-3 text-2xl font-black tracking-tight text-ink">{value}</p><p className="mt-1 text-[11px] text-ink-3">{detail}</p>
  </article>;
}

export function IndependentPerformanceCenter({ records, loading = false }: Props) {
  const data = useMemo(() => {
    const eligible = records.filter((row) => row.granularity >= 1800);
    const sorted = [...eligible].sort((a, b) => b.signal_epoch - a.signal_epoch);
    const tp1 = eligible.filter((row) => row.tp1_hit_epoch !== null).length;
    const tp2 = eligible.filter((row) => row.tp2_hit_epoch !== null).length;
    const tp3 = eligible.filter((row) => row.status === 'TP3').length;
    const stopped = eligible.filter((row) => row.status === 'Stopped').length;
    const open = eligible.filter((row) => row.status === 'Open').length;
    const resolved = tp3 + stopped;
    const completion = resolved ? Math.round((tp3 / resolved) * 100) : null;
    const markets = new Set(eligible.map((row) => row.symbol)).size;
    return { eligible: sorted, tp1, tp2, tp3, stopped, open, resolved, completion, markets };
  }, [records]);

  return <main className="mt-8 space-y-5">
    <section className="relative overflow-hidden rounded-3xl border border-accent/25 bg-gradient-to-br from-[#122a40] via-[#0a1727] to-[#080e19] p-5 sm:p-7">
      <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-accent/15 blur-3xl" />
      <div className="relative">
        <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.22em] text-accent"><Activity className="h-4 w-4" /> SuperTech performance intelligence</p>
        <h1 className="mt-2 text-3xl font-black tracking-tight text-white sm:text-4xl">Signal Performance Centre</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-300">Track recorded signal outcomes across M30 and higher timeframes, review target progress and see how the signal engine has performed over time.</p>
        <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[.05] px-3 py-1.5 text-[11px] text-slate-200"><ShieldAlert className="h-3.5 w-3.5 text-amber-300" /> Signal outcomes only — not personal broker trades or profit and loss.</div>
      </div>
    </section>
    {loading && !data.eligible.length ? <div className="rounded-2xl border border-line/15 bg-surface/[.035] p-6 text-sm text-ink-2">Loading recorded signal outcomes…</div> : null}
    <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Metric label="Recorded signals" value={String(data.eligible.length)} detail={`${data.markets} markets · M30+`} icon={Activity} />
      <Metric label="Reached TP1" value={String(data.tp1)} detail="Signals that touched first target" icon={Target} />
      <Metric label="Reached TP2" value={String(data.tp2)} detail="Signals that touched second target" icon={TrendingUp} />
      <Metric label="Reached TP3" value={String(data.tp3)} detail="Completed third target" icon={CheckCircle2} />
      <Metric label="Stopped" value={String(data.stopped)} detail="Recorded stop-loss outcomes" icon={TrendingDown} />
      <Metric label="Still open" value={String(data.open)} detail="Outcome not yet closed" icon={Clock3} />
      <Metric label="Resolved outcomes" value={String(data.resolved)} detail="TP3 or stop-loss only" icon={Activity} />
      <Metric label="TP3 completion" value={data.completion === null ? '—' : `${data.completion}%`} detail="TP3 ÷ (TP3 + stopped)" icon={Target} />
    </section>
    <section className="rounded-3xl border border-line/15 bg-surface/[.035] p-5 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-2"><div><p className="text-[10px] font-bold uppercase tracking-[.2em] text-accent">Recent records</p><h2 className="mt-1 text-xl font-bold text-ink">Signal outcome ledger</h2></div><p className="text-xs text-ink-3">M30 and higher · latest 20</p></div>
      {!data.eligible.length ? <div className="mt-5 rounded-2xl border border-dashed border-line/20 p-6 text-center"><Activity className="mx-auto h-7 w-7 text-ink-3" /><p className="mt-3 text-sm font-semibold text-ink">No eligible signal outcomes yet</p><p className="mt-1 text-xs leading-relaxed text-ink-3">As M30+ signals are recorded and their outcomes update, they will appear here. Lower timeframes are intentionally excluded from this performance calculation.</p></div> :
        <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[620px] text-left text-xs">
          <thead><tr className="border-b border-line/15 text-ink-3"><th className="px-3 py-3 font-semibold">Market / timeframe</th><th className="px-3 py-3 font-semibold">Direction</th><th className="px-3 py-3 font-semibold">Signal time</th><th className="px-3 py-3 font-semibold">Entry</th><th className="px-3 py-3 font-semibold">Outcome</th><th className="px-3 py-3 font-semibold">Targets</th></tr></thead>
          <tbody>{data.eligible.slice(0, 20).map((row) => <tr key={row.signal_key} className="border-b border-line/10 last:border-0">
            <td className="px-3 py-3"><p className="font-semibold text-ink">{row.asset_name}</p><p className="mt-0.5 text-ink-3">{row.timeframe}</p></td>
            <td className={`px-3 py-3 font-bold ${row.direction === 'BUY' ? 'text-emerald-400' : 'text-rose-400'}`}>{row.direction}</td>
            <td className="px-3 py-3 text-ink-2">{dateLabel(row.signal_epoch)}</td>
            <td className="px-3 py-3 font-mono text-ink-2">{row.entry.toFixed(row.digits)}</td>
            <td className="px-3 py-3"><span className={`rounded-full border px-2 py-1 font-semibold ${row.status === 'Stopped' ? 'border-rose-400/25 text-rose-400' : row.status === 'Open' ? 'border-amber-300/25 text-amber-300' : 'border-emerald-400/25 text-emerald-400'}`}>{row.status}</span></td>
            <td className="px-3 py-3 text-ink-2">{[row.tp1_hit_epoch, row.tp2_hit_epoch, row.tp3_hit_epoch].filter((epoch) => epoch !== null).length}/3</td>
          </tr>)}</tbody>
        </table></div>}
    </section>
    <p className="text-xs leading-relaxed text-ink-3">Historical signal outcomes are calculated from available candle data and may differ from real broker fills due to spreads, slippage, execution delays and account-specific conditions. The TP3 completion figure is a descriptive record statistic, not a guaranteed win rate or investment return.</p>
  </main>;
}
