import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, AlertTriangle, ArrowDownRight, ArrowUpRight, Clock3, ExternalLink, Newspaper, RefreshCw, Sparkles } from 'lucide-react';

type Item = { id: string; title: string; source: string; url: string; publishedAt: string; summary: string; category: string; assets: string[]; impact: 'HIGH'|'MEDIUM'|'LOW'; direction: 'BUY'|'SELL'|'WAIT'; confidence: number; explanation: string; watchFor: string };
type Payload = { items: Item[]; generatedAt: string; aiAvailable: boolean; error?: string };
const FILTERS = ['All', 'Crypto', 'Forex & macro', 'Commodities', 'Geopolitics'];
const relativeTime = (date: string) => { const age = Math.max(0, Date.now() - Date.parse(date)); const minutes = Math.floor(age / 60000); return minutes < 60 ? minutes + 'm ago' : minutes < 1440 ? Math.floor(minutes / 60) + 'h ago' : Math.floor(minutes / 1440) + 'd ago'; };

export function NewsIntelligence() {
  const [payload, setPayload] = useState<Payload | null>(null);
  const [filter, setFilter] = useState('All');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const response = await fetch('/api/news-intelligence', { credentials: 'include', cache: 'no-store' });
      const data = await response.json() as Payload;
      if (!response.ok) throw new Error(data.error || 'Could not load news.');
      setPayload(data);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load news.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const items = useMemo(() => (payload?.items || []).filter((item) => filter === 'All' || item.category === filter), [payload, filter]);
  const buy = (payload?.items || []).filter((item) => item.direction === 'BUY').length;
  const sell = (payload?.items || []).filter((item) => item.direction === 'SELL').length;
  const wait = (payload?.items || []).filter((item) => item.direction === 'WAIT').length;
  return <section className="mt-7 space-y-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-accent"><Sparkles className="h-4 w-4" /> Market awareness</p><h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink">News Intelligence</h1><p className="mt-1 max-w-2xl text-sm text-ink-2">Understand what is happening in markets, why it may matter, and what price action to watch next.</p></div>
      <button onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-line/20 bg-surface/[0.06] px-3 py-2 text-sm font-semibold text-ink disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh</button>
    </div>
    <div className="grid gap-3 sm:grid-cols-3">
      <div className="rounded-2xl border border-up/20 bg-up/[0.06] p-4"><p className="text-xs text-ink-3">Positive bias</p><p className="mt-1 text-2xl font-semibold text-up">{buy} <span className="text-xs font-medium">BUY</span></p></div>
      <div className="rounded-2xl border border-down/20 bg-down/[0.06] p-4"><p className="text-xs text-ink-3">Negative bias</p><p className="mt-1 text-2xl font-semibold text-down">{sell} <span className="text-xs font-medium">SELL</span></p></div>
      <div className="rounded-2xl border border-line/15 bg-surface/[0.035] p-4"><p className="text-xs text-ink-3">No clear direction</p><p className="mt-1 text-2xl font-semibold text-ink">{wait} <span className="text-xs font-medium">WAIT</span></p></div>
    </div>
    {payload && !payload.aiAvailable && <div className="flex items-start gap-2 rounded-xl border border-warn/25 bg-warn/5 p-3 text-xs leading-relaxed text-ink-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warn" /> Headlines are loading, but AI interpretation is not configured yet. Add the OPENAI_API_KEY secret to the Cloudflare Pages environment to enable event analysis and directional bias.</div>}
    <div className="flex gap-2 overflow-x-auto pb-1">{FILTERS.map((name) => <button key={name} onClick={() => setFilter(name)} className={`shrink-0 rounded-full border px-3 py-2 text-xs font-semibold transition-colors ${filter === name ? 'border-accent/40 bg-accent/10 text-accent' : 'border-line/15 text-ink-2 hover:bg-surface/[0.06]'}`}>{name}</button>)}</div>
    {error && <div className="rounded-xl border border-down/20 bg-down/5 p-4 text-sm text-ink-2">{error}<button onClick={() => void load()} className="ml-2 font-semibold text-accent">Try again</button></div>}
    {loading && !payload && <div className="grid gap-3">{[1,2,3].map((n) => <div key={n} className="h-36 animate-pulse rounded-2xl border border-line/10 bg-surface/[0.035]" />)}</div>}
    {!loading && !error && items.length === 0 && <div className="rounded-2xl border border-line/15 bg-surface/[0.035] p-8 text-center"><Newspaper className="mx-auto h-8 w-8 text-ink-3" /><p className="mt-3 text-sm font-semibold text-ink">No headlines in this category right now</p><p className="mt-1 text-xs text-ink-3">Try another category or refresh the feed.</p></div>}
    <div className="space-y-3">{items.map((item) => <article key={item.id} className="rounded-2xl border border-line/15 bg-surface/[0.035] p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-3"><span className="font-semibold text-ink-2">{item.source}</span><span>·</span><span>{item.category}</span><span>·</span><span className="inline-flex items-center gap-1"><Clock3 className="h-3 w-3" />{relativeTime(item.publishedAt)}</span><span className="ml-auto rounded-full border border-line/20 px-2 py-1">{item.impact} IMPACT</span></div>
      <h2 className="mt-2 text-base font-semibold leading-snug text-ink">{item.title}</h2>
      {item.summary && <p className="mt-2 text-sm leading-relaxed text-ink-2">{item.summary}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">{item.direction === 'BUY' ? <span className="inline-flex items-center gap-1 rounded-full bg-up/10 px-2.5 py-1 text-xs font-bold text-up"><ArrowUpRight className="h-3.5 w-3.5" /> BUY bias</span> : item.direction === 'SELL' ? <span className="inline-flex items-center gap-1 rounded-full bg-down/10 px-2.5 py-1 text-xs font-bold text-down"><ArrowDownRight className="h-3.5 w-3.5" /> SELL bias</span> : <span className="rounded-full bg-surface/[0.08] px-2.5 py-1 text-xs font-bold text-ink-2">WAIT</span>}
      {item.confidence > 0 && <span className="text-xs text-ink-3">{item.confidence}% confidence</span>}
      {item.assets.map((asset) => <span key={asset} className="rounded-md border border-line/15 px-2 py-1 text-[11px] text-ink-2">{asset}</span>)}</div>
      <button onClick={() => setExpanded((current) => current === item.id ? null : item.id)} className="mt-3 text-xs font-semibold text-accent">{expanded === item.id ? 'Hide AI analysis' : 'What this means'}</button>
      {expanded === item.id && <div className="mt-3 space-y-2 rounded-xl border border-accent/15 bg-accent/[0.035] p-3"><p className="text-sm leading-relaxed text-ink-2">{item.explanation}</p><p className="text-xs leading-relaxed text-ink-3"><span className="font-semibold text-ink-2">Watch for:</span> {item.watchFor}</p></div>}
      <div className="mt-3 flex items-center justify-between gap-3 border-t border-line/10 pt-3"><span className="text-[10px] text-ink-3">News bias only · not an entry/TP/SL signal</span><a href={item.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-accent">Original source <ExternalLink className="h-3 w-3" /></a></div>
    </article>)}</div>
    <p className="flex items-start gap-2 text-[11px] leading-relaxed text-ink-3"><Activity className="mt-0.5 h-3.5 w-3.5 shrink-0" /> News can move markets unpredictably. BUY/SELL labels are AI-assessed directional context, not guaranteed predictions or broker instructions. Confirm every idea against SuperTech AI's technical signals and risk controls.</p>
  </section>;
}
