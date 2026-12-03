import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowUpRight, CalendarClock, Clock3, RefreshCw, Sparkles } from 'lucide-react';

type CalendarEvent = {
  id: string; ts: number; time: string; currency: string; impact: string; title: string;
  forecast: string; previous: string; actual: string; status: string;
};
type CalendarSignal = {
  eventId: string; bias: 'BUY' | 'SELL' | 'WAIT'; confidence: string;
  affectedAssets: string[]; explanation: string; surprise: string;
};
type CalendarPayload = {
  calendar?: { events?: CalendarEvent[]; signals?: CalendarSignal[]; error?: string | null };
};
type Props = { symbol: string };
type CalendarMode = 'upcoming' | 'released';

function countdown(ts: number, now: number) {
  const minutes = Math.max(0, Math.floor((ts * 1000 - now) / 60000));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ${minutes % 60}m`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h`;
}
function localTime(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'Time pending';
  return new Intl.DateTimeFormat('en-KE', {
    timeZone: 'Africa/Nairobi', weekday: 'short', day: '2-digit', month: 'short',
    hour: '2-digit', minute: '2-digit', hour12: true,
  }).format(date);
}
function relevantCurrencies(symbol: string) {
  const value = symbol.toUpperCase().replace(/[^A-Z]/g, '');
  const currencies = ['USD','EUR','GBP','JPY','AUD','NZD','CAD','CHF','CNY'];
  const matches = currencies.filter((currency) => value.includes(currency));
  if (value.includes('XAU') || value.includes('GOLD')) matches.push('USD');
  return [...new Set(matches)];
}
function impactTone(impact: string) {
  return impact === 'high' ? 'border-rose-400/30 bg-rose-400/10 text-rose-300'
    : impact === 'medium' ? 'border-amber-400/30 bg-amber-400/10 text-amber-300'
    : 'border-line/15 bg-surface/[.04] text-ink-3';
}

export function AnalysisNewsCalendar({ symbol }: Props) {
  const [payload, setPayload] = useState<CalendarPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());
  const [mode, setMode] = useState<CalendarMode>('upcoming');

  async function load(quiet = false) {
    if (quiet) setRefreshing(true); else setLoading(true);
    try {
      const response = await fetch('/api/news-intelligence?topic=all', {
        credentials: 'include', cache: 'no-store',
      });
      const data = await response.json().catch(() => ({})) as CalendarPayload & { detail?: string };
      if (!response.ok) throw new Error(data.detail || 'Economic calendar is temporarily unavailable.');
      setPayload(data);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Economic calendar is temporarily unavailable.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    void load();
    const refresh = window.setInterval(() => { void load(true); }, 5 * 60 * 1000);
    const clock = window.setInterval(() => setNow(Date.now()), 15000);
    return () => { window.clearInterval(refresh); window.clearInterval(clock); };
  }, []);

  const currencies = useMemo(() => relevantCurrencies(symbol), [symbol]);
  const signals = payload?.calendar?.signals ?? [];
  const signalMap = useMemo(() => new Map(signals.map((signal) => [signal.eventId, signal])), [signals]);
  const events = useMemo(() => (payload?.calendar?.events ?? [])
    .filter((event) => (event.impact === 'high' || event.impact === 'medium') &&
      (mode === 'upcoming' ? event.ts * 1000 > now : event.ts * 1000 <= now && !!event.actual?.trim()))
    .sort((a, b) => mode === 'upcoming' ? a.ts - b.ts : b.ts - a.ts)
    .sort((a, b) => Number(currencies.includes(b.currency)) - Number(currencies.includes(a.currency)))
    .slice(0, mode === 'upcoming' ? 6 : 4), [payload, now, mode, currencies]);
  const relatedCount = events.filter((event) => currencies.includes(event.currency)).length;
  const highCount = events.filter((event) => event.impact === 'high').length;
  const mediumCount = events.filter((event) => event.impact === 'medium').length;

  return (
    <section className="overflow-hidden rounded-3xl border border-accent/20 bg-surface/[.035]">
      <div className="relative overflow-hidden border-b border-line/10 bg-gradient-to-r from-[#0b1930] via-[#101b31] to-[#10243b] p-5 sm:p-6">
        <div className="pointer-events-none absolute -right-10 -top-20 h-48 w-48 rounded-full bg-sky-400/10 blur-3xl" />
        <div className="relative flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.2em] text-sky-300"><CalendarClock className="h-4 w-4" /> News risk · Economic calendar</p>
            <h2 className="mt-1 text-xl font-bold text-white">Upcoming events affecting the market</h2>
            <p className="mt-1 text-xs text-slate-300">High and medium impact · Nairobi time (EAT)</p>
          </div>
          <button type="button" onClick={() => void load(true)} disabled={loading || refreshing}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-sky-300/25 bg-sky-300/10 px-3 py-2 text-xs font-semibold text-sky-100 hover:bg-sky-300/15 disabled:opacity-50">
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
        <div className="relative mt-4 flex flex-wrap gap-2">
          <span className="rounded-full border border-white/15 bg-white/[.06] px-3 py-1.5 text-[10px] font-bold text-white">{events.length} {mode === 'upcoming' ? 'upcoming events' : 'recent releases'}</span>
          <span className="rounded-full border border-rose-300/20 bg-rose-300/10 px-3 py-1.5 text-[10px] font-bold text-rose-100">{highCount} high impact</span>
          <span className="rounded-full border border-amber-300/20 bg-amber-300/10 px-3 py-1.5 text-[10px] font-bold text-amber-100">{mediumCount} medium</span>
          <span className="rounded-full border border-sky-300/20 bg-sky-300/10 px-3 py-1.5 text-[10px] font-bold text-sky-100">{relatedCount} linked to {symbol}</span>
        </div>
      </div>

      {error && <div className="flex flex-wrap items-center gap-2 border-b border-amber-400/15 bg-amber-400/[.04] px-5 py-3 text-xs text-amber-200"><AlertTriangle className="h-4 w-4 shrink-0" />{error}<button type="button" onClick={() => void load()} className="font-bold underline">Try again</button></div>}
      {!error && payload?.calendar?.error && <p className="border-b border-amber-400/15 bg-amber-400/[.04] px-5 py-3 text-xs text-amber-200">Calendar source temporarily unavailable: {payload.calendar.error}</p>}

      <div className="flex flex-wrap items-center gap-2 border-b border-line/10 px-4 py-3 sm:px-5">
        <button type="button" onClick={() => setMode('upcoming')} className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${mode === 'upcoming' ? 'border-sky-300/40 bg-sky-300/15 text-sky-100' : 'border-line/15 text-ink-3'}`}>Upcoming</button>
        <button type="button" onClick={() => setMode('released')} className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${mode === 'released' ? 'border-sky-300/40 bg-sky-300/15 text-sky-100' : 'border-line/15 text-ink-3'}`}>Released with actuals</button>
      </div>
      {loading && !payload ? <div className="space-y-3 p-5">{[1,2,3].map((n) => <div key={n} className="h-20 animate-pulse rounded-2xl bg-surface/[.06]" />)}</div>
        : events.length === 0 ? <div className="p-7 text-center"><Clock3 className="mx-auto h-7 w-7 text-ink-3" /><p className="mt-2 text-sm font-semibold text-ink">{mode === 'upcoming' ? 'No high or medium impact events are currently listed' : 'No recent releases with actual figures are available'}</p><p className="mt-1 text-xs text-ink-3">The calendar will refresh automatically. Events are shown in Nairobi time.</p></div>
        : <div className="divide-y divide-line/10">
          {events.map((event) => {
            const signal = signalMap.get(event.id);
            const related = currencies.includes(event.currency);
            return <article key={event.id} className={`grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-5 ${related ? 'bg-accent/[.025]' : ''}`}>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md border border-accent/20 bg-accent/[.07] px-2 py-1 text-[10px] font-black text-accent">{event.currency}</span>
                  <span className={`rounded-full border px-2 py-1 text-[9px] font-bold uppercase ${impactTone(event.impact)}`}>{event.impact} impact</span>
                  {related && <span className="text-[9px] font-bold uppercase tracking-wide text-sky-300">Relevant to {symbol}</span>}
                  {event.status === 'tentative' && <span className="text-[9px] text-amber-300">Tentative time</span>}
                </div>
                <h3 className="mt-2 text-sm font-bold leading-snug text-ink">{event.title}</h3>
                <p className="mt-1 text-[11px] text-ink-3">{localTime(event.time || new Date(event.ts * 1000).toISOString())}</p>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
                  <span className="text-ink-3">Previous: <b className="text-ink-2">{event.previous || '—'}</b></span>
                  <span className="text-ink-3">Consensus: <b className="text-ink-2">{event.forecast || '—'}</b></span>
                  <span className="text-ink-3">Actual: <b className="text-ink-2">{event.actual || 'Pending'}</b></span>
                </div>
                {signal && <div className="mt-3 rounded-xl border border-accent/15 bg-accent/[.04] p-3">
                  <div className="flex flex-wrap items-center gap-2"><Sparkles className="h-3.5 w-3.5 text-accent" /><span className="text-[10px] font-black uppercase text-accent">Fundamental context</span><span className="rounded-full border border-line/15 px-2 py-1 text-[10px] font-bold text-ink-2">{signal.bias} · {signal.confidence}</span></div>
                  <p className="mt-1 text-xs leading-relaxed text-ink-2">{signal.explanation}</p>
                </div>}
              </div>
              <div className="flex items-center justify-between gap-3 sm:min-w-28 sm:flex-col sm:items-end">
                <span className="text-xs font-bold tabular-nums text-sky-300">{mode === 'upcoming' ? 'In ' + countdown(event.ts, now) : 'Released'}</span>
                <span className="text-[10px] text-ink-3">{related ? 'Asset watch' : 'Market watch'}</span>
              </div>
            </article>;
          })}
        </div>}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line/10 bg-surface/[.025] p-4 sm:px-5">
        <p className="max-w-2xl text-[10px] leading-relaxed text-ink-3">News is context, not a trade trigger. A scheduled event can cause volatility in either direction; wait for the actual release and confirm the market response against technical structure.</p>
        <button type="button" onClick={() => window.dispatchEvent(new CustomEvent('supertech:navigate', { detail: 'news' }))}
          className="inline-flex items-center gap-1.5 rounded-xl border border-accent/20 px-3 py-2 text-xs font-semibold text-accent hover:bg-accent/[.06]">Open full News Intelligence <ArrowUpRight className="h-3.5 w-3.5" /></button>
      </div>
    </section>
  );
}
