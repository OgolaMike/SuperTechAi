import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchNewsIntelligence } from '@/lib/independentApi';
import { Activity, AlertTriangle, ArrowDownRight, ArrowUpRight, CalendarDays, Clock3, ExternalLink, Globe2, Newspaper, RefreshCw, Search, Sparkles } from 'lucide-react';

// Market themes are evidence summaries only; they never create a trade signal.
type Impact = 'bullish' | 'bearish' | 'mixed' | 'neutral';
type Article = {
  id: string; title: string; url: string; publishedAt: string | null; source: string; country: string; image: string | null;
  analysis: { explanation: string; impact: Impact; confidence: 'low' | 'medium' | 'high'; affectedAssets: string[]; tradingBias: 'BUY' | 'SELL' | 'WAIT'; catalysts: string[]; riskNote: string };
};
type CalendarEvent = { ts: number; time: string; currency: string; impact: 'high' | 'medium' | 'low' | 'holiday' | string; title: string; forecast: string; previous: string; actual: string; id: string; status: string; moved_from?: string; period?: string; confidence?: string };
type CalendarSignal = { eventId: string; bias: 'BUY' | 'SELL' | 'WAIT'; confidence: 'low' | 'medium' | 'high'; affectedAssets: string[]; explanation: string; surprise: string; caution: string; reactionWindowMinutes?: number };
type Feed = { articles: Article[]; marketSummary: string; aiAvailable: boolean; fetchedAt: string; disclaimer: string; newsSource?: string; feedError?: string | null; calendar?: { events: CalendarEvent[]; signals: CalendarSignal[]; aiAvailable: boolean; fetchedAt: string | null; error: string | null; timezone: string; signalNote: string } };
const CURRENCY_REGIONS: Record<string, { name: string; flag: string }> = {
  USD: { name: 'United States', flag: '🇺🇸' }, EUR: { name: 'Euro area', flag: '🇪🇺' },
  GBP: { name: 'United Kingdom', flag: '🇬🇧' }, JPY: { name: 'Japan', flag: '🇯🇵' },
  CHF: { name: 'Switzerland', flag: '🇨🇭' }, CAD: { name: 'Canada', flag: '🇨🇦' },
  AUD: { name: 'Australia', flag: '🇦🇺' }, NZD: { name: 'New Zealand', flag: '🇳🇿' },
  CNY: { name: 'China', flag: '🇨🇳' }, SEK: { name: 'Sweden', flag: '🇸🇪' },
  NOK: { name: 'Norway', flag: '🇳🇴' }, MXN: { name: 'Mexico', flag: '🇲🇽' },
  ZAR: { name: 'South Africa', flag: '🇿🇦' }, TRY: { name: 'Türkiye', flag: '🇹🇷' },
};
function releaseComparison(event: CalendarEvent) {
  const parse = (value: string) => {
    const parsed = Number.parseFloat(value.replace(/,/g, '').replace(/[^0-9+.-]/g, ''));
    return Number.isFinite(parsed) ? parsed : null;
  };
  const actual = parse(event.actual), forecast = parse(event.forecast);
  if (actual === null || forecast === null) return 'Actual-versus-forecast comparison unavailable';
  const difference = actual - forecast;
  if (difference === 0) return 'In line with forecast';
  const precision = Math.min(6, Math.max(0, (event.actual.split('.')[1] ?? '').length));
  const amount = Math.abs(difference).toFixed(precision);
  return difference > 0 ? `+${amount} versus forecast (above)` : `−${amount} versus forecast (below)`;
}
function eventReactionWindow(event: CalendarEvent, signal?: CalendarSignal) {
  if (signal?.reactionWindowMinutes) return Math.max(10, Math.min(180, signal.reactionWindowMinutes));
  const title = event.title.toLowerCase();
  if (/interest rate|rate decision|monetary policy|fomc|policy statement/.test(title)) return 90;
  if (event.impact === 'high') return 60;
  if (event.impact === 'medium') return 30;
  return 15;
}
function eventPairCalls(currency: string, bias: CalendarSignal['bias']) {
  if (bias === 'WAIT') return [];
  const pairs: Record<string, Array<{ symbol: string; currencyIsBase: boolean }>> = {
    USD: [{symbol:'EUR/USD',currencyIsBase:false},{symbol:'GBP/USD',currencyIsBase:false},{symbol:'AUD/USD',currencyIsBase:false},{symbol:'NZD/USD',currencyIsBase:false},{symbol:'USD/JPY',currencyIsBase:true},{symbol:'USD/CAD',currencyIsBase:true},{symbol:'USD/CHF',currencyIsBase:true}],
    GBP: [{symbol:'GBP/USD',currencyIsBase:true},{symbol:'EUR/GBP',currencyIsBase:false},{symbol:'GBP/JPY',currencyIsBase:true}],
    EUR: [{symbol:'EUR/USD',currencyIsBase:true},{symbol:'EUR/GBP',currencyIsBase:true},{symbol:'EUR/JPY',currencyIsBase:true}],
    JPY: [{symbol:'USD/JPY',currencyIsBase:false},{symbol:'EUR/JPY',currencyIsBase:false},{symbol:'GBP/JPY',currencyIsBase:false}],
    AUD: [{symbol:'AUD/USD',currencyIsBase:true},{symbol:'AUD/JPY',currencyIsBase:true}],
    NZD: [{symbol:'NZD/USD',currencyIsBase:true}],
    CAD: [{symbol:'USD/CAD',currencyIsBase:false},{symbol:'CAD/JPY',currencyIsBase:true}],
    CHF: [{symbol:'USD/CHF',currencyIsBase:false},{symbol:'EUR/CHF',currencyIsBase:true}],
  };
  return (pairs[currency] ?? []).map(pair => ({...pair, action: (bias === 'BUY') === pair.currencyIsBase ? 'BUY' as const : 'SELL' as const}));
}
function eventGuide(title: string) {
  const name = title.toLowerCase();
  if (/jobless claims|unemployment claims|initial claims|continuing claims/.test(name)) return {
    category: 'Labour market', units: 'People / claims',
    description: 'Measures the number of people claiming unemployment benefits. It is used to assess the strength of the labour market.',
    higher: 'More claims than expected can indicate a weakening labour market and may weigh on the currency.',
    lower: 'Fewer claims than expected can indicate a stronger labour market and may support the currency.',
  };
  if (/consumer price|\bcpi\b|inflation|producer price|\bppi\b/.test(name)) return {
    category: 'Inflation', units: 'Index / percentage',
    description: 'Tracks changes in prices paid by consumers or producers and helps markets assess inflation pressure and likely interest-rate decisions.',
    higher: 'A higher reading can lift interest-rate expectations and support the currency, although the market reaction depends on the central bank outlook.',
    lower: 'A lower reading can reduce rate expectations and weigh on the currency, depending on the wider inflation trend.',
  };
  if (/pmi|purchasing managers/.test(name)) return {
    category: 'Business activity', units: 'Index',
    description: 'Surveys businesses about activity, orders, employment and confidence. Readings above 50 generally indicate expansion; below 50 indicate contraction.',
    higher: 'A stronger reading than expected can point to improving activity and may support the currency.',
    lower: 'A weaker reading than expected can point to slowing activity and may weigh on the currency.',
  };
  if (/gross domestic product|\bgdp\b/.test(name)) return {
    category: 'Economic growth', units: 'Percentage change',
    description: 'Measures the change in the total value of goods and services produced by an economy.',
    higher: 'Stronger growth than expected can support the currency by improving the economic outlook.',
    lower: 'Weaker growth than expected can weigh on the currency by raising concerns about economic momentum.',
  };
  if (/retail sales/.test(name)) return {
    category: 'Consumer spending', units: 'Percentage change',
    description: 'Measures changes in sales at retailers and provides a view of household spending.',
    higher: 'Stronger sales can indicate resilient consumer demand and may support the currency.',
    lower: 'Weaker sales can signal softer demand and may weigh on the currency.',
  };
  if (/interest rate|rate decision|monetary policy/.test(name)) return {
    category: 'Central bank policy', units: 'Rate / decision',
    description: 'Reports a central bank decision or policy update. Markets compare the decision and guidance with what was already expected.',
    higher: 'A more restrictive rate decision or guidance can support the currency, but surprises and forward guidance matter.',
    lower: 'A less restrictive decision or guidance can weigh on the currency, but the full statement matters.',
  };
  if (/speech|press conference|minutes/.test(name)) return {
    category: 'Central bank communication', units: 'Commentary',
    description: 'Central bank communication can change expectations for future interest rates. The wording and tone matter more than a numerical surprise.',
    higher: 'There is no simple higher/lower reading. Watch for more restrictive language than markets expect.',
    lower: 'There is no simple higher/lower reading. Watch for more accommodative language than markets expect.',
  };
  return {
    category: 'Economic indicator', units: 'As reported by provider',
    description: 'This release provides information about the economy. Compare the actual figure with consensus and the previous release before interpreting it.',
    higher: 'A higher result is not automatically positive or negative; the meaning depends on what the indicator measures.',
    lower: 'A lower result is not automatically positive or negative; the meaning depends on what the indicator measures.',
  };
}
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
function calendarTime(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'Time unavailable';
  return new Intl.DateTimeFormat('en-KE', { timeZone: 'Africa/Nairobi', weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true }).format(date);
}
function eventCountdown(ts: number, now: number) {
  const minutes = Math.round((ts * 1000 - now) / 60000);
  if (minutes <= 0) return 'Released';
  if (minutes < 60) return 'In ' + minutes + 'm';
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (hours < 24) return 'In ' + hours + 'h ' + remainder + 'm';
  return 'In ' + Math.floor(hours / 24) + 'd ' + (hours % 24) + 'h';
}
function calendarImpactClass(impact: string) {
  if (impact === 'high') return 'border-rose-400/30 bg-rose-400/10 text-rose-300';
  if (impact === 'medium') return 'border-amber-400/30 bg-amber-400/10 text-amber-300';
  return 'border-line/15 bg-surface/[.05] text-ink-2';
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
  const [calendarMode, setCalendarMode] = useState<'all' | 'upcoming' | 'released'>('all');
  const [impactFilter, setImpactFilter] = useState<'all' | 'high' | 'medium' | 'low'>('all');
  const [calendarCurrency, setCalendarCurrency] = useState('all');
  const [calendarSearch, setCalendarSearch] = useState('');
  const [calendarRange, setCalendarRange] = useState<'all' | 'today' | 'tomorrow' | 'week'>('week');
  const [expandedEventId, setExpandedEventId] = useState<string | null>(null);
  const [clock, setClock] = useState(Date.now());
  const requestSequence = useRef(0);
  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);
  const load = useCallback(async (quiet = false) => {
    const requestId = ++requestSequence.current;
    if (quiet) setRefreshing(true); else setLoading(true);
    setError('');
    try {
      const payload = await fetchNewsIntelligence<Feed>(category);
      // Ignore responses from older category selections or superseded refreshes.
      if (requestId === requestSequence.current) setFeed(payload);
    } catch (err) {
      if (requestId === requestSequence.current) {
        setError(err instanceof Error ? err.message : 'News Intelligence could not load right now.');
      }
    } finally {
      if (requestId === requestSequence.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [category]);
  useEffect(() => {
    void load();
    const interval = window.setInterval(() => { void load(true); }, 5 * 60 * 1000);
    return () => {
      window.clearInterval(interval);
      // Prevent an in-flight request for an old category from updating this view.
      requestSequence.current += 1;
    };
  }, [load]);
  const visibleArticles = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return feed?.articles ?? [];
    return (feed?.articles ?? []).filter((item) => `${item.title} ${item.source} ${item.analysis.explanation} ${item.analysis.affectedAssets.join(' ')}`.toLowerCase().includes(term));
  }, [feed, search]);
  const calendarEvents = feed?.calendar?.events ?? [];
  const calendarSignals = feed?.calendar?.signals ?? [];
  const nairobiDateKey = (timestamp: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(timestamp));
  const todayKey = nairobiDateKey(clock);
  const tomorrowKey = nairobiDateKey(clock + 24 * 60 * 60 * 1000);
  const visibleCalendarEvents = calendarEvents.filter((event) => {
    const released = event.ts * 1000 <= clock;
    const matchesMode = calendarMode === 'all' || (calendarMode === 'upcoming' ? !released : released);
    const matchesImpact = impactFilter === 'all' || event.impact === impactFilter;
    const matchesCurrency = calendarCurrency === 'all' || event.currency === calendarCurrency;
    const matchesSearch = !calendarSearch.trim() || `${event.title} ${event.currency}`.toLowerCase().includes(calendarSearch.trim().toLowerCase());
    const eventDay = nairobiDateKey(event.ts * 1000);
    const matchesRange = calendarMode !== 'upcoming' || calendarRange === 'all' ||
      (calendarRange === 'today' && eventDay === todayKey) ||
      (calendarRange === 'tomorrow' && eventDay === tomorrowKey) ||
      (calendarRange === 'week' && event.ts * 1000 <= clock + 7 * 24 * 60 * 60 * 1000);
    return matchesMode && matchesImpact && matchesCurrency && matchesSearch && matchesRange;
  }).sort((a, b) => calendarMode === 'released' ? b.ts - a.ts : a.ts - b.ts);
  const calendarCurrencies = [...new Set(calendarEvents.map((event) => event.currency).filter(Boolean))].sort();
  const signalByEvent = new Map(calendarSignals.map((signal) => [signal.eventId, signal]));
  const latestReleaseFor = (event: CalendarEvent) => calendarEvents.filter((item) => item.currency === event.currency && item.title.trim().toLowerCase() === event.title.trim().toLowerCase() && item.ts * 1000 < clock && Boolean(item.actual)).sort((a, b) => b.ts - a.ts)[0];
  const bullish = feed?.articles.filter((item) => item.analysis.impact === 'bullish').length ?? 0;
  const bearish = feed?.articles.filter((item) => item.analysis.impact === 'bearish').length ?? 0;
  const headlineText = [
    ...(feed?.articles ?? []).map((item) => item.title.toLowerCase()),
    ...calendarEvents.map((event) => event.title.toLowerCase()),
  ].join(' ');
  const analysisThemes = [
    { label: 'Rates & inflation', terms: ['inflation', 'interest rate', 'fed ', 'federal reserve', 'central bank', 'cpi', 'pce', 'yield'], note: 'Rate expectations can move currencies, bonds, gold and equity valuations.' },
    { label: 'Crypto markets', terms: ['bitcoin', 'ethereum', 'crypto', 'digital asset', 'exchange', ' etf'], note: 'Watch liquidity, regulatory developments and spot-market confirmation.' },
    { label: 'Energy & commodities', terms: ['oil', 'crude', 'gold', 'gas', 'copper', 'opec'], note: 'Supply and demand headlines can affect commodity prices and related currencies.' },
    { label: 'Growth & equities', terms: ['gdp', 'recession', 'jobs', 'employment', 'earnings', 'stock market', 'shares'], note: 'Growth surprises can change risk appetite and index volatility.' },
    { label: 'Geopolitical risk', terms: ['war', 'sanction', 'conflict', 'tariff', 'trade dispute', 'attack'], note: 'Geopolitical headlines can cause gaps and abrupt risk-off moves.' },
  ].map((theme) => {
    const headlineMentions = (feed?.articles ?? []).filter((article) => theme.terms.some((term) => article.title.toLowerCase().includes(term))).length;
    const eventMentions = calendarEvents.filter((event) => theme.terms.some((term) => event.title.toLowerCase().includes(term))).length;
    return { ...theme, mentions: theme.terms.reduce((count, term) => count + Math.max(0, headlineText.split(term).length - 1), 0), headlineMentions, eventMentions };
  }).filter((theme) => theme.mentions > 0).sort((a, b) => b.mentions - a.mentions).slice(0, 3);

  return (
    <main className="news-intelligence mt-6 space-y-7 sm:mt-8 sm:space-y-8">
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
        <div className="rounded-2xl border border-line/15 bg-surface/[.035] p-4"><p className="text-xs font-bold uppercase tracking-wider text-ink-2">Reports in feed</p><p className="mt-1 text-2xl font-black text-ink">{loading ? '—' : feed?.articles.length ?? 0}</p></div>
        <div className="rounded-2xl border border-emerald-400/15 bg-emerald-400/[.035] p-4"><p className="text-xs font-bold uppercase tracking-wider text-emerald-300">Bullish reads</p><p className="mt-1 text-2xl font-black text-ink">{loading ? '—' : bullish}</p></div>
        <div className="rounded-2xl border border-rose-400/15 bg-rose-400/[.035] p-4"><p className="text-xs font-bold uppercase tracking-wider text-rose-300">Bearish reads</p><p className="mt-1 text-2xl font-black text-ink">{loading ? '—' : bearish}</p></div>
      </section>

      <section className="rounded-3xl border border-accent/20 bg-surface/[.035] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><p className="text-[10px] font-bold uppercase tracking-[.2em] text-accent">Market analysis</p><h2 className="mt-1 text-lg font-bold text-ink">What deserves attention now</h2></div>
          <span className="rounded-full border border-amber-400/25 bg-amber-400/[.06] px-3 py-1.5 text-[10px] font-bold text-amber-300">Directional stance: WAIT</span>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-ink-2">This is an evidence summary of available headlines and scheduled events, not an AI-generated prediction. Headlines alone cannot establish BUY or SELL direction.</p>
        <div className="mt-3 rounded-xl border border-line/10 bg-surface/[.025] p-4"><p className="text-xs font-bold uppercase tracking-wide text-ink-2">Live feed briefing</p><p className="mt-2 text-sm leading-relaxed text-ink">{feed?.marketSummary ?? (loading ? "Collecting the latest verified headlines and economic releases…" : "No market briefing is available yet.")}</p></div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-line/10 bg-surface/[.035] p-3"><p className="text-xs font-semibold uppercase tracking-wide text-ink-2">Headline coverage</p><p className="mt-1 text-xl font-black text-ink">{loading ? '…' : (feed?.articles.length ?? 0)}</p><p className="mt-1 text-xs text-ink-2">{feed?.newsSource ?? 'Waiting for feed'}</p></div>
          <div className="rounded-2xl border border-line/10 bg-surface/[.035] p-3"><p className="text-xs font-semibold uppercase tracking-wide text-ink-2">High-impact events</p><p className="mt-1 text-xl font-black text-ink">{calendarEvents.filter((event) => event.impact === 'high' && event.ts * 1000 > clock).length}</p><p className="mt-1 text-xs text-ink-2">Upcoming · EAT</p></div>
          <div className="rounded-2xl border border-line/10 bg-surface/[.035] p-3"><p className="text-xs font-semibold uppercase tracking-wide text-ink-2">Calendar coverage</p><p className="mt-1 text-xl font-black text-ink">{calendarEvents.length}</p><p className="mt-1 text-xs text-ink-2">Scheduled and released events</p></div>
        </div>
        <div className="mt-4">
          <p className="text-xs font-bold text-ink">Headline themes</p>
          {analysisThemes.length ? <div className="mt-2 grid gap-2 md:grid-cols-3">{analysisThemes.map((theme) => <article key={theme.label} className="rounded-xl border border-line/10 bg-surface/[.025] p-3"><div className="flex items-center justify-between gap-2"><h3 className="text-xs font-bold text-ink">{theme.label}</h3><span className="text-[10px] font-bold text-accent">{theme.mentions} mentions</span></div><p className="mt-2 text-sm leading-relaxed text-ink-2">{theme.note} {theme.eventMentions > 0 ? `Calendar evidence: ${theme.eventMentions} matching events.` : 'Based on current headlines.'}</p></article>)}</div> : <p className="mt-2 rounded-xl border border-line/10 bg-surface/[.025] p-3 text-xs text-ink-3">{loading ? 'Collecting headlines for analysis…' : feed?.articles.length ? 'No dominant theme detected in the current headlines.' : feed?.feedError || 'No headlines are available yet. Calendar risk remains visible below.'}</p>}
        </div>
        <p className="mt-3 text-sm leading-relaxed text-ink-2">Risk control: wait for the actual event result, compare it with consensus, then confirm the market reaction and technical structure before considering a trade.</p>
      </section>


      {feed && <section className="rounded-2xl border border-accent/20 bg-accent/[.045] p-4 sm:p-5">
        <div className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-accent" /><p className="text-xs font-bold uppercase tracking-wider text-accent">Market briefing</p><span className={`ml-auto rounded-full border px-2.5 py-1 text-[10px] font-bold ${feed.aiAvailable ? 'border-emerald-400/25 text-emerald-300' : 'border-amber-400/25 text-amber-300'}`}>{feed.aiAvailable ? 'AI analysis' : 'Headline-only mode'}</span></div>
        <p className="mt-3 text-base leading-relaxed text-ink">{feed.marketSummary}</p>
      </section>}

      <section className="overflow-hidden rounded-3xl border border-line/15 bg-surface/[.025]">
        <div className="border-b border-line/10 bg-gradient-to-r from-[#0b1930] to-[#101729] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.2em] text-sky-300"><CalendarDays className="h-4 w-4" /> Economic calendar</p><h2 className="mt-1 text-xl font-bold text-white">Market-moving events & released signals</h2><p className="mt-1 text-sm leading-relaxed text-slate-200">Nairobi time (EAT) · Previous, forecast and actual figures</p></div>
            <span className="rounded-full border border-sky-300/20 bg-sky-300/10 px-3 py-1.5 text-[10px] font-bold text-sky-200">{calendarEvents.length} events loaded</span>
          </div>
          <div className="mt-4 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
            <label className="relative block"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={calendarSearch} onChange={(event) => setCalendarSearch(event.target.value)} placeholder="Find an event or currency" className="h-10 w-full rounded-xl border border-white/10 bg-white/[.05] pl-9 pr-3 text-xs text-white placeholder:text-slate-400 outline-none focus:border-sky-300/40" /></label>
            <select value={calendarCurrency} onChange={(event) => setCalendarCurrency(event.target.value)} aria-label="Filter calendar currency" className="h-10 rounded-xl border border-white/10 bg-[#0b1930] px-3 text-xs text-white"><option value="all">All currencies</option>{calendarCurrencies.map((currency) => <option key={currency} value={currency}>{currency}</option>)}</select>
            <select value={calendarRange} onChange={(event) => setCalendarRange(event.target.value as typeof calendarRange)} disabled={calendarMode === 'released'} aria-label="Filter calendar date" className="h-10 rounded-xl border border-white/10 bg-[#0b1930] px-3 text-xs text-white disabled:opacity-40"><option value="today">Today</option><option value="tomorrow">Tomorrow</option><option value="week">Next 7 days</option><option value="all">All upcoming</option></select>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setCalendarMode('all')} className={'rounded-full border px-3.5 py-2 text-xs font-semibold ' + (calendarMode === 'all' ? 'border-sky-300/40 bg-sky-300/15 text-white' : 'border-white/10 text-slate-300')}>All events</button>
            <button type="button" onClick={() => setCalendarMode('upcoming')} className={'rounded-full border px-3.5 py-2 text-xs font-semibold ' + (calendarMode === 'upcoming' ? 'border-sky-300/40 bg-sky-300/15 text-white' : 'border-white/10 text-slate-300')}>Upcoming</button>
            <button type="button" onClick={() => setCalendarMode('released')} className={'rounded-full border px-3.5 py-2 text-xs font-semibold ' + (calendarMode === 'released' ? 'border-sky-300/40 bg-sky-300/15 text-white' : 'border-white/10 text-slate-300')}>Released</button>
            <div className="ml-auto flex flex-wrap gap-1.5">
              {(['all', 'high', 'medium', 'low'] as const).map((impact) => <button key={impact} type="button" onClick={() => setImpactFilter(impact)} className={'rounded-full border px-2.5 py-1.5 text-[10px] font-bold uppercase ' + (impactFilter === impact ? 'border-accent/40 bg-accent/10 text-accent' : 'border-line/15 text-ink-3')}>{impact === 'all' ? 'All impact' : impact}</button>)}
            </div>
          </div>
        </div>
        {feed?.calendar?.error && <p className="border-b border-amber-400/15 bg-amber-400/[.04] px-4 py-3 text-xs text-amber-200">Calendar temporarily unavailable: {feed.calendar.error}</p>}
        {!feed?.calendar?.error && visibleCalendarEvents.length === 0 && <div className="p-8 text-center"><CalendarDays className="mx-auto h-8 w-8 text-ink-3" /><p className="mt-3 text-sm font-semibold text-ink">{calendarMode === 'upcoming' ? 'No upcoming events in this impact filter' : 'No recent releases in this window'}</p><p className="mt-1 text-xs text-ink-3">The calendar refreshes automatically with News Intelligence.</p></div>}
        <div className="space-y-3 p-3 md:hidden">
          {visibleCalendarEvents.map((event) => {
            const expanded = expandedEventId === event.id;
            const region = CURRENCY_REGIONS[event.currency] ?? { name: event.currency, flag: '🌐' };
            const released = event.ts * 1000 <= clock;
            const guide = eventGuide(event.title);
            const signal = signalByEvent.get(event.id);
            return <article key={`mobile-${event.id}`} className="rounded-2xl border border-line/15 bg-surface/[.045] p-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-ink-2">
                <span className="font-semibold tabular-nums">{calendarTime(event.time)}</span>
                <span aria-label={region.name}>{region.flag} {event.currency}</span>
                <span className={'rounded-md border px-2 py-1 text-[11px] font-black uppercase ' + calendarImpactClass(event.impact)}>{event.impact}</span>
                <span className="ml-auto text-xs font-semibold text-sky-300">{released ? 'Released' : eventCountdown(event.ts, clock)}</span>
              </div>
              <button type="button" onClick={() => setExpandedEventId(expanded ? null : event.id)} aria-expanded={expanded} className="mt-3 block w-full text-left">
                <span className="block text-base font-bold leading-snug text-ink">{event.title}</span>
                <span className="mt-1 block text-xs text-ink-3">{guide.category}{event.period ? ' · ' + event.period : ''} · {expanded ? 'Hide details' : 'View event details'}</span>
              </button>
              {released && event.actual && event.forecast && <div className="mt-3 rounded-xl border border-sky-400/20 bg-sky-400/[.05] p-3"><p className="text-[10px] font-bold uppercase tracking-wide text-sky-300">Released · actual vs forecast</p><p className="mt-1 text-xs font-semibold text-ink">{releaseComparison(event)}</p>{signal ? <><div className="mt-2 flex flex-wrap items-center gap-2"><span className={'rounded-full border px-2.5 py-1 text-[11px] font-black ' + (signal.bias === 'BUY' ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300' : signal.bias === 'SELL' ? 'border-rose-400/30 bg-rose-400/10 text-rose-300' : 'border-line/20 text-ink-2')}>{signal.bias}</span><span className="text-[10px] text-ink-3">{signal.confidence} confidence</span></div>{eventPairCalls(event.currency, signal.bias).map((pair) => <div key={pair.symbol} className="mt-2 flex items-center justify-between rounded-lg bg-surface/[.06] px-3 py-2"><span className="text-xs font-bold text-ink">{pair.symbol}</span><span className={'text-xs font-black ' + (pair.action === 'BUY' ? 'text-emerald-300' : 'text-rose-300')}>{pair.action}</span></div>)}</> : <p className="mt-1 text-[10px] text-amber-200">Waiting for the released-event analysis to publish a directional bias.</p>}</div>}
              <div className="mt-3 grid grid-cols-3 gap-2">
                {[['Actual', event.actual || '—'], ['Forecast', event.forecast || '—'], ['Previous', event.previous || '—']].map(([label, value]) => <div key={label} className="min-w-0 rounded-xl bg-surface/[.06] p-2.5"><p className="text-[11px] font-semibold text-ink-3">{label}</p><p className="mt-1 break-words text-sm font-bold tabular-nums text-ink">{value}</p></div>)}
              </div>
              {expanded && <div className="mt-3 space-y-3 border-t border-line/10 pt-3">
                <p className="text-sm leading-relaxed text-ink-2">{guide.description}</p>
                <div className="grid gap-2">
                  <div className="rounded-xl bg-rose-400/[.06] p-3"><p className="text-xs font-bold text-rose-300">If higher than expected</p><p className="mt-1 text-sm leading-relaxed text-ink-2">{guide.higher}</p></div>
                  <div className="rounded-xl bg-emerald-400/[.06] p-3"><p className="text-xs font-bold text-emerald-300">If lower than expected</p><p className="mt-1 text-sm leading-relaxed text-ink-2">{guide.lower}</p></div>
                </div>
                {released && event.actual && event.forecast && <div className="rounded-xl border border-sky-400/20 bg-sky-400/[.045] p-3">
                  <p className="text-xs font-bold uppercase tracking-wide text-sky-300">Actual vs forecast · {releaseComparison(event)}</p>
                  {signal && <><p className="mt-2 text-sm leading-relaxed text-ink-2">{signal.explanation}</p><div className="mt-3 flex flex-wrap items-center gap-2"><span className="rounded-full border border-line/15 px-2.5 py-1 text-[10px] font-black text-ink">{signal.bias === 'BUY' ? event.currency + ' strength' : signal.bias === 'SELL' ? event.currency + ' weakness' : 'No clear currency edge'}</span><span className="text-[10px] text-ink-3">{signal.confidence} confidence</span></div>
                  {eventPairCalls(event.currency, signal.bias).map(pair => <div key={pair.symbol} className="mt-2 flex items-center justify-between rounded-lg bg-surface/[.06] px-3 py-2"><span className="text-xs font-bold text-ink">{pair.symbol}</span><span className={'text-xs font-black ' + (pair.action === 'BUY' ? 'text-emerald-300' : 'text-rose-300')}>{pair.action}</span></div>)}
                  <p className="mt-2 text-xs text-amber-200">{signal.caution}</p>
                  {(() => { const minutes = eventReactionWindow(event, signal); const expiry = event.ts * 1000 + minutes * 60000; return <p className="mt-2 text-[11px] font-semibold text-ink-2">{clock <= expiry ? `Initial reaction window: about ${minutes} minutes · reassess by ${new Date(expiry).toLocaleTimeString('en-KE',{timeZone:'Africa/Nairobi',hour:'2-digit',minute:'2-digit'})} EAT` : `Initial ${minutes}-minute reaction window elapsed · news signal expired; reassess current price action`}</p>; })()}</>}
                </div>}
                <p className="text-xs leading-relaxed text-ink-3">News bias is not a broker entry. Confirm spread, live price reaction and technical structure before acting.</p>
              </div>}
            </article>;
          })}
        </div>
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[760px] border-collapse text-left text-sm">
            <thead className="bg-[#0b1930] text-xs font-bold uppercase tracking-wider text-slate-200">
              <tr>
                <th className="px-3 py-3">Time (EAT)</th><th className="px-3 py-3">Currency</th><th className="px-3 py-3">Impact</th><th className="min-w-56 px-3 py-3">Event</th><th className="px-3 py-3">Actual</th><th className="px-3 py-3">Forecast</th><th className="px-3 py-3">Previous</th><th className="px-3 py-3 text-right">Countdown</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/10">
              {visibleCalendarEvents.map((event) => {
                const signal = signalByEvent.get(event.id);
                const released = event.ts * 1000 <= clock;
                const prior = latestReleaseFor(event);
                const region = CURRENCY_REGIONS[event.currency] ?? { name: event.currency, flag: '🌐' };
                const guide = eventGuide(event.title);
                const expanded = expandedEventId === event.id;
                return <React.Fragment key={event.id}>
                  {released && event.actual && event.forecast && <tr key={'release-' + event.id}><td colSpan={8} className="bg-sky-400/[.025] px-3 py-2"><div className="flex flex-wrap items-center gap-3 text-xs"><span className="font-bold uppercase tracking-wide text-sky-300">Released result</span><span className="text-ink-2">{releaseComparison(event)}</span>{signal ? <><span className={'rounded-full border px-2.5 py-1 text-[10px] font-black ' + (signal.bias === 'BUY' ? 'border-emerald-400/30 text-emerald-300' : signal.bias === 'SELL' ? 'border-rose-400/30 text-rose-300' : 'border-line/20 text-ink-2')}>{signal.bias} · {signal.confidence}</span>{eventPairCalls(event.currency, signal.bias).map((pair) => <span key={pair.symbol} className="font-bold text-ink">{pair.symbol}: <b className={pair.action === 'BUY' ? 'text-emerald-300' : 'text-rose-300'}>{pair.action}</b></span>)}</> : <span className="text-amber-200">Directional analysis pending</span>}</div></td></tr>}
                  <tr className={expanded ? 'bg-accent/[.035]' : 'bg-transparent hover:bg-surface/[.045]'}>
                    <td className="whitespace-nowrap px-3 py-3 text-xs tabular-nums text-ink-2">{calendarTime(event.time)}</td>
                    <td className="px-3 py-3"><span title={region.name} className="inline-flex items-center gap-1.5 font-bold text-ink"><span>{region.flag}</span>{event.currency}</span></td>
                    <td className="px-3 py-3"><span className={'rounded-md border px-2 py-1 text-[11px] font-black uppercase ' + calendarImpactClass(event.impact)}>{event.impact}</span></td>
                    <td className="px-3 py-3"><button type="button" onClick={() => setExpandedEventId(expanded ? null : event.id)} aria-expanded={expanded} className="text-left font-semibold leading-snug text-ink hover:text-accent">{event.title}<span className="mt-1 block text-xs font-normal text-ink-3">{guide.category}{event.status === 'tentative' ? ' · Tentative time' : ''}{event.period ? ' · ' + event.period : ''}</span></button></td>
                    <td className={'whitespace-nowrap px-3 py-3 font-bold tabular-nums ' + (event.actual ? 'text-emerald-300' : 'text-ink-3')}>{event.actual || '—'}</td>
                    <td className="whitespace-nowrap px-3 py-3 tabular-nums text-ink-2">{event.forecast || '—'}</td>
                    <td className="whitespace-nowrap px-3 py-3 tabular-nums text-ink-2">{event.previous || '—'}</td>
                    <td className={'whitespace-nowrap px-3 py-3 text-right font-black tabular-nums ' + (released ? 'text-ink-3' : 'text-sky-300')}>{released ? 'Released' : eventCountdown(event.ts, clock)}</td>
                  </tr>
                  {expanded && <tr><td colSpan={8} className="bg-surface/[.025] px-3 py-4 sm:px-5">
                    <div className="grid gap-3 lg:grid-cols-2">
                      <div className="rounded-xl border border-line/10 bg-surface/[.035] p-3">
                        <p className="text-xs font-bold text-ink">Latest release</p><p className="mt-1 text-[10px] text-ink-3">{prior ? calendarTime(prior.time) : 'Previous published result not available in this feed window'}</p>
                        <div className="mt-3 grid grid-cols-3 gap-2 text-xs"><div><p className="text-[10px] text-ink-3">Prev.</p><b className="text-ink-2">{prior?.previous || '—'}</b></div><div><p className="text-[10px] text-ink-3">Cons.</p><b className="text-ink-2">{prior?.forecast || '—'}</b></div><div><p className="text-[10px] text-ink-3">Act.</p><b className={prior?.actual ? 'text-emerald-300' : 'text-ink-2'}>{prior?.actual || event.previous || '—'}</b></div></div>
                      </div>
                      <div className="rounded-xl border border-sky-300/15 bg-sky-300/[.035] p-3">
                        <p className="text-xs font-bold text-ink">Next release · {calendarTime(event.time)}</p>
                        <div className="mt-3 grid grid-cols-3 gap-2 text-xs"><div><p className="text-[10px] text-ink-3">Prev.</p><b className="text-ink-2">{event.previous || '—'}</b></div><div><p className="text-[10px] text-ink-3">Cons.</p><b className="text-ink-2">{event.forecast || '—'}</b></div><div><p className="text-[10px] text-ink-3">Act.</p><b className={event.actual ? 'text-emerald-300' : 'text-ink-2'}>{event.actual || 'Pending'}</b></div></div>
                      </div>
                    </div>
                    <div className="mt-3 space-y-3 rounded-xl border border-accent/15 bg-accent/[.035] p-4">
                      <div><p className="text-xs font-bold text-ink">What this indicator measures</p><p className="mt-1 text-xs leading-relaxed text-ink-2">{guide.description}</p><p className="mt-1 text-[10px] text-ink-3">Category: {guide.category} · Typical units: {guide.units}</p></div>
                      <div className="grid gap-2 sm:grid-cols-2"><div className="rounded-lg bg-rose-400/[.06] p-3"><p className="text-[10px] font-bold uppercase text-rose-300">If higher than expected</p><p className="mt-1 text-xs leading-relaxed text-ink-2">{guide.higher}</p></div><div className="rounded-lg bg-emerald-400/[.06] p-3"><p className="text-[10px] font-bold uppercase text-emerald-300">If lower than expected</p><p className="mt-1 text-xs leading-relaxed text-ink-2">{guide.lower}</p></div></div>
                      {released && event.actual && event.forecast && <div className="rounded-lg border border-sky-400/20 bg-sky-400/[.04] p-3">
                        <p className="text-xs font-bold uppercase tracking-wide text-sky-300">Actual vs forecast · {releaseComparison(event)}</p>
                        {signal && <><p className="mt-2 text-xs leading-relaxed text-ink-2">{signal.explanation}</p><div className="mt-2 flex flex-wrap gap-2"><span className="rounded-full border border-line/15 px-2 py-1 text-[10px] font-black text-ink">{signal.bias === 'BUY' ? event.currency + ' strength' : signal.bias === 'SELL' ? event.currency + ' weakness' : 'WAIT'}</span><span className="text-[10px] text-ink-3">{signal.confidence} confidence</span></div>
                        <div className="mt-2 grid gap-1 sm:grid-cols-2">{eventPairCalls(event.currency, signal.bias).map(pair => <div key={pair.symbol} className="flex items-center justify-between rounded-md bg-surface/[.06] px-3 py-2"><span className="text-xs font-bold text-ink">{pair.symbol}</span><span className={'text-xs font-black ' + (pair.action === 'BUY' ? 'text-emerald-300' : 'text-rose-300')}>{pair.action}</span></div>)}</div><p className="mt-2 text-[10px] text-amber-200/80">{signal.caution}</p>
                        {(() => { const minutes = eventReactionWindow(event, signal); const expiry = event.ts * 1000 + minutes * 60000; return <p className="mt-2 text-[10px] font-semibold text-ink-2">{clock <= expiry ? `Initial reaction window: about ${minutes} minutes · reassess by ${new Date(expiry).toLocaleTimeString('en-KE',{timeZone:'Africa/Nairobi',hour:'2-digit',minute:'2-digit'})} EAT` : `Initial ${minutes}-minute window elapsed · signal expired; reassess current price action`}</p>; })()}</>}
                      </div>}
                      <p className="text-[10px] leading-relaxed text-ink-3">This is an indicator guide, not a prediction. The actual market response can differ from the typical relationship shown.</p>
                    </div>
                    {event.status === 'moved' && <p className="mt-2 text-[10px] text-amber-300">Release time changed{event.moved_from ? ' from ' + calendarTime(event.moved_from) : ''}.</p>}
                    {released && !event.actual && <p className="mt-2 text-[10px] text-amber-300">Release time passed — waiting for the provider to publish the actual figure.</p>}
                  </td></tr>}
                </React.Fragment>;
              })}
            </tbody>
          </table>
        </div>
        <div className="border-t border-line/10 bg-surface/[.025] p-4">
          <div className="flex flex-wrap items-center gap-2"><Sparkles className="h-4 w-4 text-accent" /><p className="text-xs font-bold text-ink">Released-news intelligence</p><span className="ml-auto text-[10px] text-ink-3">{feed?.calendar?.aiAvailable ? 'AI analysis active' : 'Waiting for AI analysis'}</span></div>
          <p className="mt-2 text-[11px] leading-relaxed text-ink-3">{feed?.calendar?.signalNote || 'News signals require actual and forecast values. A fundamental bias is not a confirmed chart entry.'}</p>
          <p className="mt-2 text-[10px] text-ink-3">Calendar source: <a href="https://showmytrades.com/tools/economic-calendar" target="_blank" rel="noreferrer" className="font-semibold text-accent underline">ShowMyTrades Economic Calendar</a> · Updates every 5 minutes from the news panel</p>
        </div>
      </section>
      <section className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div><p className="text-xs font-bold uppercase tracking-[.2em] text-accent">Latest reporting</p><h2 className="mt-1 text-xl font-bold text-ink">What the market is talking about</h2></div>
          <label className="relative block sm:w-72"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search headlines or assets" className="h-10 w-full rounded-xl border border-line/20 bg-surface/[.04] pl-9 pr-3 text-sm text-ink outline-none focus:border-accent" /></label>
        </div>
        {error && <div className="rounded-2xl border border-rose-400/25 bg-rose-400/[.06] p-4 text-sm text-rose-200"><AlertTriangle className="mr-2 inline h-4 w-4" />{error}<button type="button" onClick={() => void load()} className="ml-2 font-bold underline">Try again</button></div>}
        {feed?.feedError && <div role="status" className="rounded-2xl border border-amber-400/25 bg-amber-400/[.05] p-4 text-sm text-amber-200"><AlertTriangle className="mr-2 inline h-4 w-4" />Headlines are temporarily unavailable: {feed.feedError}. The economic calendar can still be used if it loaded successfully.<button type="button" onClick={() => void load(true)} className="ml-2 font-bold underline">Retry</button></div>}
        {loading && !feed && <div className="grid gap-3 lg:grid-cols-2">{[1,2,3,4].map((item) => <div key={item} className="h-56 animate-pulse rounded-2xl border border-line/15 bg-surface/[.035]" />)}</div>}
        {!loading && !error && !feed?.feedError && visibleArticles.length === 0 && <div className="rounded-2xl border border-line/15 bg-surface/[.035] p-8 text-center"><Globe2 className="mx-auto h-8 w-8 text-ink-3" /><p className="mt-3 font-semibold text-ink">No matching reports found</p><p className="mt-1 text-sm text-ink-3">Try another market category or search term.</p></div>}
        <div className="grid gap-3 xl:grid-cols-2">
          {visibleArticles.map((item) => {
            const impact = item.analysis.impact || 'neutral';
            const DirectionIcon = impact === 'bullish' ? ArrowUpRight : impact === 'bearish' ? ArrowDownRight : Activity;
            return <article key={item.id} className="overflow-hidden rounded-2xl border border-line/15 bg-surface/[.035] p-4 sm:p-5">
              <div className="flex flex-wrap items-center gap-2 text-[10px] font-semibold text-ink-3"><span className="inline-flex items-center gap-1"><Clock3 className="h-3 w-3" />{timeAgo(item.publishedAt)}</span><span>·</span><span>{item.source}</span>{item.country && <><span>·</span><span>{item.country}</span></>}</div>
              <h3 className="mt-3 text-lg font-bold leading-snug text-ink">{item.title}</h3>
              <div className="mt-3 flex flex-wrap gap-2"><span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase ${impactClass(impact)}`}><DirectionIcon className="h-3 w-3" />{impact} impact</span><span className="rounded-full border border-line/15 px-2.5 py-1 text-[10px] font-semibold text-ink-2">{item.analysis.confidence} confidence</span><span className={`rounded-full border px-2.5 py-1 text-[10px] font-bold ${item.analysis.tradingBias === 'BUY' ? 'border-emerald-400/25 text-emerald-300' : item.analysis.tradingBias === 'SELL' ? 'border-rose-400/25 text-rose-300' : 'border-line/15 text-ink-2'}`}>Bias: {item.analysis.tradingBias || 'WAIT'}</span></div>
              <p className="mt-3 text-base leading-relaxed text-ink-2">{item.analysis.explanation}</p>
              {item.analysis.affectedAssets?.length > 0 && <p className="mt-3 text-sm text-ink-2">Potentially affected: <span className="font-semibold text-ink-2">{item.analysis.affectedAssets.join(' · ')}</span></p>}
              {item.analysis.catalysts?.length > 0 && <ul className="mt-3 space-y-2 text-sm text-ink-2">{item.analysis.catalysts.slice(0,3).map((catalyst) => <li key={catalyst}>• {catalyst}</li>)}</ul>}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line/10 pt-3"><p className="max-w-[75%] text-xs leading-relaxed text-ink-2">{item.analysis.riskNote}</p><a href={item.url} target="_blank" rel="noreferrer" className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-accent/20 px-3 py-2 text-xs font-semibold text-accent hover:bg-accent/[.07]">Read source <ExternalLink className="h-3 w-3" /></a></div>
            </article>;
          })}
        </div>
      </section>
      <p className="flex items-start gap-2 rounded-xl border border-amber-400/15 bg-amber-400/[.035] p-3 text-sm leading-relaxed text-ink-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />{feed?.disclaimer || 'Market news can be incomplete, delayed or misinterpreted. This feature is informational only and does not execute trades.'}</p>
      {feed?.fetchedAt && <p className="text-right text-[10px] text-ink-3">Updated {new Date(feed.fetchedAt).toLocaleTimeString()} · Public news aggregation</p>}
    </main>
  );
}

// Release trigger: publish the Appwrite news intelligence interface.

// Release retry: publish after the NFP calendar lint correction.
