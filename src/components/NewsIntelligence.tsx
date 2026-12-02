import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, AlertTriangle, ArrowDownRight, ArrowUpRight, Clock3, ExternalLink, Globe2, Newspaper, RefreshCw, Search, Sparkles } from 'lucide-react';

type Impact = 'bullish' | 'bearish' | 'mixed' | 'neutral';
type Article = {
  id: string; title: string; url: string; publishedAt: string | null; source: string; country: string; image: string | null;
  analysis: { explanation: string; impact: Impact; confidence: 'low' | 'medium' | 'high'; affectedAssets: string[]; tradingBias: 'BUY' | 'SELL' | 'WAIT'; catalysts: string[]; riskNote: string };
};
type Feed = { articles: Article[]; marketSummary: string; aiAvailable: boolean; fetchedAt: string; disclaimer: string };
const CATEGORIES = [
  { id: 'all', label: 'All markets' }, { id: 'crypto', label: 'Crypto' }, { id: 'forex', label: 'Forex' },
  { id: 'macro', label: 'Economy' }, { id: 'equities', label: 'Stocks' }, { id: 'commodities', label: 'Commodities' },
];
function timeAgo(value: string | null) {
  if (!value) return 'Time unavailable';
  const elapsed = Math.max(0, Date.now() - new Date(value).getTime());
  if (!Number.isFinite(elapsed)) return 'Time unavailable';
  const minutes = Math.floor(elapsed / 60000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}
function impactClass(impact: Impact) {
  if (impact === 'bullish') return 'border-emerald-400/25 bg-emerald-400/10 text-emerald-300';
  if (impact === 'bearish') return 'border-rose-400/25 bg-rose-400/10 text-rose-300';
  if (impact === 'mixed') return 'border-amber-400/25 bg-amber-400/10 text-amber-300';
  return 'border-line/20 bg-surface/[.05] text-ink-2';
}
export function NewsIntelligence() {
  const [category, setCategory] = useState('all');
  const [feed, setFeed] = useState<Feed | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const load = useCallback(async (quiet = false) => {
    if (quiet) setRefreshing(true); else setLoading(true);
    setError('');
    try {
      const response = await fetch(`/api/news-intelligence?topic=${encodeURIComponent(category)}`, { credentials: 'include', cache: 'no-store' });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.detail || (response.status === 401 ? 'Please sign in again to view member news.' : 'News Intelligence could not load right now.'));
      setFeed(payload as Feed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'News Intelligence could not load right now.');
    } finally { setLoading(false); setRefreshing(false); }
  }, [category]);
  useEffect(() => {
    void load();
    const interval = window.setInterval(() => { void load(true); }, 5 * 60 * 1000);
    return () => window.clearInterval(interval);
  }, [load]);
  const visibleArticles = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return feed?.articles ?? [];
    return (feed?.articles ?? []).filter((item) => `${item.title} ${item.source} ${item.analysis.explanation} ${item.analysis.affectedAssets.join(' ')}`.toLowerCase().includes(term));
  }, [feed, search]);
  const bullish = feed?.articles.filter((item) => item.analysis.impact === 'bullish').length ?? 0;
  const bearish = feed?.articles.filter((item) => item.analysis.impact === 'bearish').length ?? 0;
  return (
    <main className="mt-8 space-y-6">
      <section className="relative overflow-hidden rounded-3xl border border-accent/25 bg-gradient-to-br from-[#0a172b] via-[#0a1020] to-[#101426] p-5 shadow-[0_20px_70px_-40px_rgba(40,120,255,.5)] sm:p-7">
        <div className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full bg-sky-500/10 blur-3xl" />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.24em] text-sky-300"><Newspaper className="h-4 w-4" /> SuperTech AI · Intelligence desk</p>
            <h1 className="mt-2 text-3xl font-black tracking-tight text-white sm:text-4xl">News Intelligence</h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">Follow market-moving reports, understand why they may matter, and review a cautious directional assessment across major markets.</p>
          </div>
          <button type="button" onClick={() => void load(true)} disabled={loading || refreshing} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-sky-300/30 bg-sky-300/10 px-4 text-sm font-semibold text-sky-100 hover:bg-sky-300/15 disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />Refresh news</button>
        </div>
        <div className="relative mt-6 flex flex-wrap gap-2">
          {CATEGORIES.map((item) => <button key={item.id} type="button" onClick={() => setCategory(item.id)} className={`rounded-full border px-3.5 py-2 text-xs font-semibold transition-colors ${category === item.id ? 'border-sky-300/50 bg-sky-300/15 text-white' : 'border-white/10 bg-white/[.035] text-slate-300 hover:bg-white/[.08]'}`}>{item.label}</button>)}
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-line/15 bg-surface/[.035] p-4"><p className="text-[10px] font-bold uppercase tracking-wider text-ink-3">Reports in feed</p><p className="mt-1 text-2xl font-black text-ink">{loading ? '—' : feed?.articles.length ?? 0}</p></div>
        <div className="rounded-2xl border border-emerald-400/15 bg-emerald-400/[.035] p-4"><p className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">Bullish reads</p><p className="mt-1 text-2xl font-black text-ink">{loading ? '—' : bullish}</p></div>
        <div className="rounded-2xl border border-rose-400/15 bg-rose-400/[.035] p-4"><p className="text-[10px] font-bold uppercase tracking-wider text-rose-300">Bearish reads</p><p className="mt-1 text-2xl font-black text-ink">{loading ? '—' : bearish}</p></div>
      </section>

      {feed && <section className="rounded-2xl border border-accent/20 bg-accent/[.045] p-4 sm:p-5">
        <div className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-accent" /><p className="text-xs font-bold uppercase tracking-wider text-accent">Market briefing</p><span className={`ml-auto rounded-full border px-2.5 py-1 text-[10px] font-bold ${feed.aiAvailable ? 'border-emerald-400/25 text-emerald-300' : 'border-amber-400/25 text-amber-300'}`}>{feed.aiAvailable ? 'AI analysis' : 'Headline-only mode'}</span></div>
        <p className="mt-3 text-sm leading-relaxed text-ink">{feed.marketSummary}</p>
      </section>}

      <section className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div><p className="text-[10px] font-bold uppercase tracking-[.2em] text-accent">Latest reporting</p><h2 className="mt-1 text-xl font-bold text-ink">What the market is talking about</h2></div>
          <label className="relative block sm:w-72"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search headlines or assets" className="h-10 w-full rounded-xl border border-line/20 bg-surface/[.04] pl-9 pr-3 text-sm text-ink outline-none focus:border-accent" /></label>
        </div>
        {error && <div className="rounded-2xl border border-rose-400/25 bg-rose-400/[.06] p-4 text-sm text-rose-200"><AlertTriangle className="mr-2 inline h-4 w-4" />{error}<button type="button" onClick={() => void load()} className="ml-2 font-bold underline">Try again</button></div>}
        {loading && !feed && <div className="grid gap-3 lg:grid-cols-2">{[1,2,3,4].map((item) => <div key={item} className="h-56 animate-pulse rounded-2xl border border-line/15 bg-surface/[.035]" />)}</div>}
        {!loading && !error && visibleArticles.length === 0 && <div className="rounded-2xl border border-line/15 bg-surface/[.035] p-8 text-center"><Globe2 className="mx-auto h-8 w-8 text-ink-3" /><p className="mt-3 font-semibold text-ink">No matching reports found</p><p className="mt-1 text-sm text-ink-3">Try another market category or search term.</p></div>}
        <div className="grid gap-3 xl:grid-cols-2">
          {visibleArticles.map((item) => {
            const impact = item.analysis.impact || 'neutral';
            const DirectionIcon = impact === 'bullish' ? ArrowUpRight : impact === 'bearish' ? ArrowDownRight : Activity;
            return <article key={item.id} className="overflow-hidden rounded-2xl border border-line/15 bg-surface/[.035] p-4 sm:p-5">
              <div className="flex flex-wrap items-center gap-2 text-[10px] font-semibold text-ink-3"><span className="inline-flex items-center gap-1"><Clock3 className="h-3 w-3" />{timeAgo(item.publishedAt)}</span><span>·</span><span>{item.source}</span>{item.country && <><span>·</span><span>{item.country}</span></>}</div>
              <h3 className="mt-3 text-base font-bold leading-snug text-ink">{item.title}</h3>
              <div className="mt-3 flex flex-wrap gap-2"><span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase ${impactClass(impact)}`}><DirectionIcon className="h-3 w-3" />{impact} impact</span><span className="rounded-full border border-line/15 px-2.5 py-1 text-[10px] font-semibold text-ink-2">{item.analysis.confidence} confidence</span><span className={`rounded-full border px-2.5 py-1 text-[10px] font-bold ${item.analysis.tradingBias === 'BUY' ? 'border-emerald-400/25 text-emerald-300' : item.analysis.tradingBias === 'SELL' ? 'border-rose-400/25 text-rose-300' : 'border-line/15 text-ink-2'}`}>Bias: {item.analysis.tradingBias || 'WAIT'}</span></div>
              <p className="mt-3 text-sm leading-relaxed text-ink-2">{item.analysis.explanation}</p>
              {item.analysis.affectedAssets?.length > 0 && <p className="mt-3 text-xs text-ink-3">Potentially affected: <span className="font-semibold text-ink-2">{item.analysis.affectedAssets.join(' · ')}</span></p>}
              {item.analysis.catalysts?.length > 0 && <ul className="mt-3 space-y-1 text-xs text-ink-3">{item.analysis.catalysts.slice(0,3).map((catalyst) => <li key={catalyst}>• {catalyst}</li>)}</ul>}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line/10 pt-3"><p className="max-w-[75%] text-[10px] leading-relaxed text-ink-3">{item.analysis.riskNote}</p><a href={item.url} target="_blank" rel="noreferrer" className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-accent/20 px-3 py-2 text-xs font-semibold text-accent hover:bg-accent/[.07]">Read source <ExternalLink className="h-3 w-3" /></a></div>
            </article>;
          })}
        </div>
      </section>
      <p className="flex items-start gap-2 rounded-xl border border-amber-400/15 bg-amber-400/[.035] p-3 text-[11px] leading-relaxed text-ink-3"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />{feed?.disclaimer || 'Market news can be incomplete, delayed or misinterpreted. This feature is informational only and does not execute trades.'}</p>
      {feed?.fetchedAt && <p className="text-right text-[10px] text-ink-3">Updated {new Date(feed.fetchedAt).toLocaleTimeString()} · Public news aggregation</p>}
    </main>
  );
}
