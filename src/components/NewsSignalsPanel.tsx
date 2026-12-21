import { useCallback, useEffect, useState } from 'react';
import { Activity, ArrowDownRight, ArrowUpRight, Clock3, ExternalLink, Newspaper, RefreshCw } from 'lucide-react';

type Direction = 'BUY' | 'SELL' | 'WAIT';
type NewsSignal = {
  id: string;
  headline: string;
  summary?: string;
  instrument?: string;
  direction: Direction;
  releasedAt: string;
  updatedAt?: string;
  source?: string;
  sourceUrl?: string;
  confidence?: number;
  rationale?: string;
};

type FeedResponse = { signals?: NewsSignal[]; updatedAt?: string; status?: string };

const FEED_URL = import.meta.env.VITE_NEWS_SIGNALS_ENDPOINT as string | undefined;
const POLL_MS = 30_000;

function validSignal(value: unknown): value is NewsSignal {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return typeof item.id === 'string' && typeof item.headline === 'string'
    && ['BUY', 'SELL', 'WAIT'].includes(String(item.direction))
    && typeof item.releasedAt === 'string' && !Number.isNaN(Date.parse(item.releasedAt));
}

function timeLabel(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

export function NewsSignalsPanel() {
  const [signals, setSignals] = useState<NewsSignal[]>([]);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async (manual = false) => {
    if (!FEED_URL) {
      setError('News signal feed is not configured yet. Connect a verified economic-news provider to enable live release signals.');
      setLoading(false);
      setRefreshing(false);
      return;
    }
    if (manual) setRefreshing(true);
    try {
      const response = await fetch(FEED_URL, { headers: { Accept: 'application/json' }, cache: 'no-store' });
      if (!response.ok) throw new Error(`News feed returned ${response.status}`);
      const payload = await response.json() as FeedResponse;
      if (!Array.isArray(payload.signals)) throw new Error('News feed response is missing its signals list.');
      setSignals(payload.signals.filter(validSignal).sort((a, b) => Date.parse(b.releasedAt) - Date.parse(a.releasedAt)));
      setUpdatedAt(typeof payload.updatedAt === 'string' ? payload.updatedAt : new Date().toISOString());
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not refresh news signals.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const latest = signals[0];
  const directionColor = latest?.direction === 'BUY' ? 'text-up' : latest?.direction === 'SELL' ? 'text-down' : 'text-ink-2';
  const DirectionIcon = latest?.direction === 'BUY' ? ArrowUpRight : latest?.direction === 'SELL' ? ArrowDownRight : Activity;

  return (
    <section className="mt-6 space-y-5" aria-label="News signals">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent">News intelligence</p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-ink">News Signals</h2>
          <p className="mt-1 text-sm text-ink-2">One clear market direction after verified news releases.</p>
        </div>
        <button type="button" onClick={() => void refresh(true)} disabled={refreshing}
          className="inline-flex items-center gap-2 rounded-xl border border-line/20 px-3 py-2 text-sm font-semibold text-ink-2 hover:bg-surface/[.07] disabled:opacity-50">
          <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-warn/25 bg-warn/5 p-4 text-sm text-ink-2" role="status">
          <p className="font-semibold text-ink">{FEED_URL ? 'News feed unavailable' : 'Live news connection needed'}</p>
          <p className="mt-1">{error}</p>
        </div>
      )}

      {loading ? (
        <div className="animate-pulse rounded-2xl border border-line/15 bg-surface/[.035] p-8 text-sm text-ink-3">Loading latest news signals…</div>
      ) : latest ? (
        <article className="overflow-hidden rounded-2xl border border-line/20 bg-surface/[.035]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/15 px-4 py-3">
            <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-2"><span className="h-2 w-2 rounded-full bg-up" /> Latest released news</span>
            <span className="text-xs text-ink-3">{latest.instrument || 'Market-wide'}</span>
          </div>
          <div className="grid gap-4 p-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
            <div className="min-w-0">
              <h3 className="text-lg font-semibold leading-snug text-ink">{latest.headline}</h3>
              {latest.summary && <p className="mt-2 text-sm leading-relaxed text-ink-2">{latest.summary}</p>}
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-ink-3">
                <span className="inline-flex items-center gap-1.5"><Clock3 className="h-3.5 w-3.5" /> Released {timeLabel(latest.releasedAt)}</span>
                {latest.source && <span>{latest.source}</span>}
                {latest.sourceUrl && <a href={latest.sourceUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-accent hover:underline">Source <ExternalLink className="h-3 w-3" /></a>}
              </div>
            </div>
            <div className="flex min-w-28 flex-col items-center justify-center rounded-xl border border-line/15 bg-canvas/60 px-5 py-4">
              <DirectionIcon className={`h-7 w-7 ${directionColor}`} />
              <span className={`mt-1 text-3xl font-black tracking-tight ${directionColor}`}>{latest.direction}</span>
              <span className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-ink-3">Signal</span>
            </div>
          </div>
          {latest.rationale && <div className="border-t border-line/15 px-5 py-3 text-sm text-ink-2">{latest.rationale}</div>}
        </article>
      ) : (
        <div className="rounded-2xl border border-line/15 bg-surface/[.025] p-8 text-center">
          <Newspaper className="mx-auto h-7 w-7 text-ink-3" />
          <p className="mt-3 font-semibold text-ink">No released-news signal yet</p>
          <p className="mt-1 text-sm text-ink-3">New releases will appear here when the feed confirms them and the analysis supports a direction.</p>
        </div>
      )}

      {signals.length > 1 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-ink">Recent signals</h3>
          {signals.slice(1, 8).map((signal) => (
            <article key={signal.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line/15 bg-surface/[.025] px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ink">{signal.headline}</p>
                <p className="mt-1 text-xs text-ink-3">{signal.instrument || 'Market-wide'} · {timeLabel(signal.releasedAt)}</p>
              </div>
              <span className={`text-sm font-bold ${signal.direction === 'BUY' ? 'text-up' : signal.direction === 'SELL' ? 'text-down' : 'text-ink-2'}`}>{signal.direction}</span>
            </article>
          ))}
        </div>
      )}

      <div className="rounded-xl border border-line/15 px-4 py-3 text-xs leading-relaxed text-ink-3">
        Signals are analytical opinions, not guarantees or instructions to trade. News can cause rapid price changes, wider spreads and slippage. Confirm market conditions and manage risk before acting.
        {updatedAt && <span className="mt-1 block">Feed last updated: {timeLabel(updatedAt)}</span>}
      </div>
    </section>
  );
}
