import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { AlertTriangle, Clock3, ExternalLink, Newspaper, RefreshCw, Sparkles } from 'lucide-react';
import { supabase } from '@/lib/supabase';

type NewsArticle = {
  id: string;
  title: string;
  url: string;
  source: string;
  publishedAt: string;
  summary: string;
  category: string;
  impact: 'high' | 'medium' | 'low';
  sentiment: 'positive' | 'negative' | 'mixed' | 'neutral';
  affectedAssets: string[];
  direction: 'BUY' | 'SELL' | 'WAIT';
  confidence: number;
  explanation: string;
  marketMeaning: string;
  horizon: string;
};
type NewsResponse = { articles: NewsArticle[]; updatedAt: string; aiAvailable: boolean; warning?: string };

const FILTERS = ['All', 'Crypto', 'Forex & macro', 'Commodities', 'Geopolitics'] as const;

export function NewsIntelligence() {
  const [data, setData] = useState<NewsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('All');
  const [expanded, setExpanded] = useState<string | null>(null);

  const load = useCallback(async (quiet = false) => {
    if (quiet) setRefreshing(true); else setLoading(true);
    setError('');
    try {
      const { data: result, error: invokeError } = await supabase.functions.invoke('news-intelligence', { body: {} });
      if (invokeError) throw invokeError;
      if (!result || !Array.isArray(result.articles)) throw new Error('The news service returned an unexpected response.');
      setData(result as NewsResponse);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'News intelligence is temporarily unavailable.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const visible = (data?.articles ?? []).filter((article) => filter === 'All' || article.category === filter);
  const highImpact = (data?.articles ?? []).filter((article) => article.impact === 'high').length;

  return (
    <section className="mt-8 space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent">Understand the event · anticipate the impact</p>
          <h2 className="mt-1 flex items-center gap-2 text-2xl font-semibold tracking-tight text-ink"><Newspaper className="h-6 w-6 text-accent" /> News Intelligence</h2>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-2">Live financial headlines interpreted by AI, with affected markets, likely implications and a directional news bias.</p>
        </div>
        <button type="button" onClick={() => void load(true)} disabled={refreshing} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-line/15 bg-surface/[0.04] px-4 text-sm font-semibold text-ink-2 hover:text-ink disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} /> Refresh news</button>
      </header>

      <div className="grid gap-3 sm:grid-cols-3">
        <Metric icon={<Newspaper className="h-4 w-4" />} label="Stories analysed" value={String(data?.articles.length ?? 0)} />
        <Metric icon={<AlertTriangle className="h-4 w-4" />} label="High-impact events" value={String(highImpact)} />
        <Metric icon={<Sparkles className="h-4 w-4" />} label="AI interpretation" value={data?.aiAvailable ? 'Active' : 'Unavailable'} />
      </div>

      {error && <div role="alert" className="rounded-xl border border-down/25 bg-down/5 p-4 text-sm text-down">{error}<button type="button" onClick={() => void load()} className="ml-2 underline">Try again</button></div>}
      {data?.warning && <p className="rounded-xl border border-warn/20 bg-warn/5 p-3 text-xs leading-relaxed text-ink-2">{data.warning}</p>}

      <div className="flex flex-wrap gap-2" aria-label="Filter news">
        {FILTERS.map((item) => <button key={item} type="button" onClick={() => setFilter(item)} aria-pressed={filter === item} className={filter === item ? 'rounded-full border border-accent/35 bg-accent/10 px-3 py-2 text-xs font-semibold text-accent' : 'rounded-full border border-line/15 bg-surface/[0.03] px-3 py-2 text-xs font-medium text-ink-2 hover:text-ink'}>{item}</button>)}
      </div>

      {loading && <div className="grid gap-3 lg:grid-cols-2">{[1, 2, 3, 4].map((item) => <div key={item} className="h-48 animate-pulse rounded-2xl border border-line/10 bg-surface/[0.035]" />)}</div>}
      {!loading && !error && visible.length === 0 && <div className="rounded-2xl border border-line/10 bg-surface/[0.03] p-10 text-center"><Newspaper className="mx-auto h-8 w-8 text-ink-3" /><p className="mt-3 text-sm font-semibold text-ink">No stories in this category yet</p><p className="mt-1 text-xs text-ink-3">Try another category or refresh the feed.</p></div>}

      <div className="grid gap-4 xl:grid-cols-2">
        {visible.map((article) => {
          const isOpen = expanded === article.id;
          return <article key={article.id} className="rounded-2xl border border-line/15 bg-surface/[0.035] p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${article.impact === 'high' ? 'bg-down/10 text-down' : article.impact === 'medium' ? 'bg-warn/10 text-warn' : 'bg-surface/10 text-ink-3'}`}>{article.impact} impact</span>
              <span className="rounded-full border border-line/15 px-2.5 py-1 text-[10px] font-semibold text-ink-3">{article.category}</span>
              <span className="ml-auto text-[10px] text-ink-3">{article.source}</span>
            </div>
            <h3 className="mt-3 text-base font-semibold leading-snug text-ink">{article.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-ink-2">{article.summary}</p>
            <div className="mt-4 rounded-xl border border-line/10 bg-canvas/50 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-[0.15em] text-accent">AI news signal</span>
                <span className={`rounded-lg px-2.5 py-1 text-xs font-bold ${article.direction === 'BUY' ? 'bg-up/10 text-up' : article.direction === 'SELL' ? 'bg-down/10 text-down' : 'bg-warn/10 text-warn'}`}>{article.direction}</span>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-ink">{article.marketMeaning}</p>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-3">
                <span>AI confidence: {Math.round(article.confidence)}%</span>
                <span>Potential horizon: {article.horizon}</span>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {article.affectedAssets.slice(0, 5).map((asset) => <span key={asset} className="rounded-md border border-line/15 px-2 py-1 text-[10px] font-semibold text-ink-2">{asset}</span>)}
              <button type="button" onClick={() => setExpanded(isOpen ? null : article.id)} className="ml-auto text-xs font-semibold text-accent hover:underline">{isOpen ? 'Less analysis' : 'Full analysis'}</button>
            </div>
            {isOpen && <div className="mt-4 space-y-3 border-t border-line/10 pt-4">
              <div><p className="text-[10px] font-bold uppercase tracking-wider text-accent">What happened</p><p className="mt-1 text-sm leading-relaxed text-ink-2">{article.summary}</p></div>
              <div><p className="text-[10px] font-bold uppercase tracking-wider text-accent">What it means</p><p className="mt-1 text-sm leading-relaxed text-ink-2">{article.explanation}</p></div>
              <div><p className="text-[10px] font-bold uppercase tracking-wider text-accent">Market reaction to watch</p><p className="mt-1 text-sm leading-relaxed text-ink-2">{article.marketMeaning}</p></div>
            </div>}
            <div className="mt-4 flex items-center justify-between gap-3 border-t border-line/10 pt-3">
              <span className="inline-flex items-center gap-1.5 text-[10px] text-ink-3"><Clock3 className="h-3 w-3" /> {formatAge(article.publishedAt)}</span>
              <a href={article.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline">Original source <ExternalLink className="h-3 w-3" /></a>
            </div>
          </article>;
        })}
      </div>
      {data?.updatedAt && <p className="text-right text-[10px] text-ink-3">Feed refreshed {new Date(data.updatedAt).toLocaleString()}</p>}
      <p className="rounded-xl border border-warn/20 bg-warn/5 p-3 text-xs leading-relaxed text-ink-2">News signals express an AI-interpreted directional bias, not a broker order or a guaranteed prediction. Confirm the live chart, spreads, volatility and existing Super Signals before trading. Breaking headlines can be revised or misleading.</p>
    </section>
  );
}

function Metric({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return <div className="rounded-xl border border-line/10 bg-surface/[0.03] p-4"><div className="flex items-center gap-2 text-accent">{icon}<span className="text-[10px] font-semibold uppercase tracking-wider text-ink-3">{label}</span></div><p className="mt-2 text-xl font-semibold text-ink">{value}</p></div>;
}
function formatAge(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Time unavailable';
  const minutes = Math.max(0, Math.floor((Date.now() - date.getTime()) / 60_000));
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} hr ago`;
  return date.toLocaleString();
}
