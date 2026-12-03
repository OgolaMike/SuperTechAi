type NewsEnv = { OPENAI_API_KEY?: string; OPENAI_NEWS_MODEL?: string; APPWRITE_PROJECT_ID?: string };
type GdeltArticle = { url?: string; title?: string; seendate?: string; domain?: string; sourcecountry?: string; language?: string; socialimage?: string };
type NewsItem = { id: string; title: string; url: string; publishedAt: string | null; source: string; country: string; image: string | null; category: string; };
type CalendarEvent = { ts: number; time: string; currency: string; impact: 'high' | 'medium' | 'low' | 'holiday' | string; title: string; forecast: string; previous: string; actual: string; id: string; status: string; moved_from?: string; period?: string; confidence?: string };
type CalendarSignal = { eventId: string; bias: 'BUY' | 'SELL' | 'WAIT'; confidence: 'low' | 'medium' | 'high'; affectedAssets: string[]; explanation: string; surprise: string; caution: string };

const APPWRITE_ENDPOINT = 'https://fra.cloud.appwrite.io/v1';
const DEFAULT_PROJECT = '6b06de46003dde834eb6';
const TOPICS: Record<string, string> = {
  all: '(cryptocurrency OR bitcoin OR ethereum OR forex OR currency OR inflation OR interest rates OR central bank OR stock market OR oil OR gold)',
  crypto: '(cryptocurrency OR bitcoin OR ethereum OR crypto exchange OR digital assets)',
  forex: '(forex OR foreign exchange OR currency OR dollar OR euro OR yen OR central bank)',
  macro: '(inflation OR interest rates OR central bank OR Federal Reserve OR monetary policy OR GDP)',
  equities: '(stock market OR equities OR Nasdaq OR S&P 500 OR earnings OR shares)',
  commodities: '(gold OR crude oil OR natural gas OR copper OR commodities)',
};
function json(data: unknown, status = 200, cache = 'private, no-store') {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache, 'x-content-type-options': 'nosniff' } });
}
type NewsAnalysis = { marketSummary: string; articles: Array<{ id: string; explanation: string; impact: string; confidence: string; affectedAssets: string[]; tradingBias: string; catalysts: string[]; riskNote: string }> };
async function explainWithAI(items: NewsItem[], apiKey: string, model: string): Promise<NewsAnalysis> {
  const input = items.slice(0, 12).map((item) => ({ id: item.id, headline: item.title, source: item.source, publishedAt: item.publishedAt }));
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: 'You are a cautious financial-news analyst. Use only the supplied headlines; do not invent facts, prices, events, or causal links. A headline alone is weak evidence. Return JSON with marketSummary (string) and articles (array of objects with id, explanation, impact [bullish|bearish|mixed|neutral], confidence [low|medium|high], affectedAssets (string array), tradingBias [BUY|SELL|WAIT], catalysts (string array), riskNote (string)). Default to WAIT when evidence is incomplete. Never present this as a guaranteed prediction or a trade instruction.' },
        { role: 'user', content: JSON.stringify(input) },
      ],
    }),
  });
  if (!response.ok) throw new Error(`AI analysis unavailable (${response.status})`);
  const payload = await response.json() as { choices?: Array<{ message?: { content?: string } }> };
  const content = payload.choices?.[0]?.message?.content;
  if (!content) throw new Error('AI analysis returned no explanation.');
  const parsed = JSON.parse(content) as Partial<NewsAnalysis>;
  if (typeof parsed.marketSummary !== 'string' || !Array.isArray(parsed.articles)) throw new Error('AI analysis returned an incomplete response.');
  return { marketSummary: parsed.marketSummary.slice(0, 1200), articles: parsed.articles.filter((entry) => entry && typeof entry.id === 'string').map((entry) => ({
    id: entry.id, explanation: String(entry.explanation || '').slice(0, 900), impact: String(entry.impact || 'neutral'),
    confidence: String(entry.confidence || 'low'), affectedAssets: Array.isArray(entry.affectedAssets) ? entry.affectedAssets.slice(0, 6).map(String) : [],
    tradingBias: String(entry.tradingBias || 'WAIT'), catalysts: Array.isArray(entry.catalysts) ? entry.catalysts.slice(0, 4).map(String) : [],
    riskNote: String(entry.riskNote || 'Headline-based analysis; confirm the full source and live market response.').slice(0, 400),
  })) };
}
async function analyzeReleasedCalendarEvents(events: CalendarEvent[], apiKey: string, model: string): Promise<CalendarSignal[]> {
  const eligible = events.filter((event) => event.actual?.trim() && event.forecast?.trim() && event.impact !== 'holiday').sort((left, right) => right.ts - left.ts).slice(0, 12);
  if (!eligible.length) return [];
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: 'You are a cautious macroeconomic news analyst. Analyze ONLY events with a published actual and forecast. Compare actual with forecast, consider what the indicator measures (for example, higher inflation is not automatically bullish for a currency), the previous value, and likely first-order currency implications. Return JSON {signals:[{eventId,bias,confidence,affectedAssets,explanation,surprise,caution}]}. bias must be BUY, SELL, or WAIT and means directional fundamental bias for the named assets, not an entry instruction. Map currencies to common liquid symbols where defensible (USD: EURUSD, GBPUSD, USDJPY, XAUUSD; EUR: EURUSD, EURJPY; GBP: GBPUSD, EURGBP; JPY: USDJPY, EURJPY; AUD: AUDUSD, AUDJPY; NZD: NZDUSD; CAD: USDCAD, CADJPY; CHF: USDCHF, EURCHF; CNY: USDCNH). If the result is ambiguous, mixed, already priced in, or lacks a defensible interpretation, return WAIT and low confidence. Do not invent prices, entry levels, stop losses, targets, or market reactions. Explain the surprise versus consensus in plain language. Keep each explanation and caution concise.' },
        { role: 'user', content: JSON.stringify(eligible.map((event) => ({ eventId: event.id, title: event.title, currency: event.currency, impact: event.impact, actual: event.actual, forecast: event.forecast, previous: event.previous, period: event.period, releasedAt: event.time }))) },
      ],
    }),
  });
  if (!response.ok) throw new Error(`Calendar AI unavailable (${response.status})`);
  const payload = await response.json() as { choices?: Array<{ message?: { content?: string } }> };
  const content = payload.choices?.[0]?.message?.content;
  if (!content) throw new Error('Calendar AI returned no analysis.');
  const parsed = JSON.parse(content) as { signals?: Array<Partial<CalendarSignal>> };
  if (!Array.isArray(parsed.signals)) throw new Error('Calendar AI returned an incomplete response.');
  const allowed = new Set(eligible.map((event) => event.id));
  return parsed.signals.filter((signal) => typeof signal.eventId === 'string' && allowed.has(signal.eventId)).map((signal) => ({
    eventId: signal.eventId!,
    bias: signal.bias === 'BUY' || signal.bias === 'SELL' ? signal.bias : 'WAIT',
    confidence: signal.confidence === 'high' || signal.confidence === 'medium' ? signal.confidence : 'low',
    affectedAssets: Array.isArray(signal.affectedAssets) ? signal.affectedAssets.slice(0, 5).map(String) : [],
    explanation: String(signal.explanation || 'The release does not establish a clear directional edge.').slice(0, 700),
    surprise: String(signal.surprise || 'Not established').slice(0, 180),
    caution: String(signal.caution || 'Wait for the live market reaction and technical confirmation.').slice(0, 300),
  }));
}
function fallbackExplanation(items: NewsItem[]) {
  const articles = items.map((item) => ({
    id: item.id,
    explanation: 'Review the linked report and confirm the details against a second reliable source. The headline alone does not establish the likely direction or size of a market move.',
    impact: 'neutral', confidence: 'low', affectedAssets: [], tradingBias: 'WAIT',
    catalysts: ['Verify the full report', 'Check price reaction and market liquidity'],
    riskNote: 'Headline-only assessment. No directional edge is established.',
  }));
  return { marketSummary: 'News is collected from public reporting. AI analysis is not configured, so the feed is showing a cautious headline-only assessment. Configure OPENAI_API_KEY on the Pages Function to enable AI explanations.', articles } as NewsAnalysis;
}
export const onRequestGet: PagesFunction<NewsEnv> = async ({ request, env }) => {
  const url = new URL(request.url);
  const origin = request.headers.get('origin');
  if (origin && origin !== url.origin) return json({ error: 'origin_not_allowed' }, 403);

  const projectId = env.APPWRITE_PROJECT_ID || DEFAULT_PROJECT;
  const cookie = request.headers.get('cookie') || '';
  if (!cookie) return json({ error: 'sign_in_required' }, 401);
  let sessionCheck: Response;
  try {
    sessionCheck = await fetch(`${APPWRITE_ENDPOINT}/account`, {
      method: 'GET',
      headers: { 'x-appwrite-project': projectId, cookie, accept: 'application/json' },
    });
  } catch {
    return json({ error: 'membership_verification_unavailable' }, 503);
  }
  if (!sessionCheck.ok) return json({ error: 'sign_in_required' }, 401);
  const account = await sessionCheck.json() as { $id?: string };
  if (!account.$id) return json({ error: 'sign_in_required' }, 401);

  let jwtResponse: Response;
  try {
    jwtResponse = await fetch(`${APPWRITE_ENDPOINT}/account/jwts`, {
      method: 'POST',
      headers: { 'x-appwrite-project': projectId, cookie, 'content-type': 'application/json', accept: 'application/json' },
      body: '{}',
    });
  } catch {
    return json({ error: 'membership_verification_unavailable' }, 503);
  }
  if (!jwtResponse.ok) return json({ error: 'membership_verification_unavailable' }, 503);
  const jwtPayload = await jwtResponse.json() as { jwt?: string };
  if (!jwtPayload.jwt) return json({ error: 'membership_verification_unavailable' }, 503);

  let membershipResponse: Response;
  try {
    membershipResponse = await fetch('https://supertechai-independent-api.mikedavid45.workers.dev/api/membership/status', {
      headers: { authorization: `Bearer ${jwtPayload.jwt}`, accept: 'application/json' },
      signal: AbortSignal.timeout(7000),
    });
  } catch {
    return json({ error: 'membership_verification_unavailable' }, 503);
  }
  if (!membershipResponse.ok) return json({ error: 'membership_verification_unavailable' }, 503);
  const membership = await membershipResponse.json() as { approved?: boolean; status?: string };
  if (membership.approved !== true || membership.status !== 'approved') {
    return json({ error: 'approved_membership_required' }, 403);
  }

  let calendarEvents: CalendarEvent[] = [];
  let calendarError = '';
  let calendarFetchedAt = '';
  try {
    const calendarUrl = new URL('https://showmytrades.com/api/public/calendar/v1');
    calendarUrl.searchParams.set('impact', 'high,medium,low');
    calendarUrl.searchParams.set('days', '7');
    calendarUrl.searchParams.set('format', 'json');
    const calendarResponse = await fetch(calendarUrl.toString(), { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(9000) });
    if (!calendarResponse.ok) throw new Error(`Calendar provider returned ${calendarResponse.status}.`);
    const calendarPayload = await calendarResponse.json() as { events?: CalendarEvent[]; generated_at?: string; server_time?: number };
    calendarEvents = (Array.isArray(calendarPayload.events) ? calendarPayload.events : []).filter((event) =>
      typeof event.id === 'string' && typeof event.ts === 'number' && typeof event.title === 'string' && typeof event.currency === 'string'
    ).sort((left, right) => left.ts - right.ts).slice(0, 250);
    calendarFetchedAt = calendarPayload.generated_at || new Date().toISOString();
  } catch (error) {
    calendarError = error instanceof Error ? error.message : 'Economic calendar is temporarily unavailable.';
    console.error('Economic calendar fetch failed:', error);
  }

  const topic = (url.searchParams.get('topic') || 'all').toLowerCase();
  const query = TOPICS[topic] || TOPICS.all;
  const gdeltUrl = new URL('https://api.gdeltproject.org/api/v2/doc/doc');
  gdeltUrl.searchParams.set('query', query);
  gdeltUrl.searchParams.set('mode', 'ArtList');
  gdeltUrl.searchParams.set('format', 'json');
  gdeltUrl.searchParams.set('maxrecords', '30');
  gdeltUrl.searchParams.set('sort', 'HybridRel');
  gdeltUrl.searchParams.set('timespan', '24h');

  let raw: { articles?: GdeltArticle[] };
  try {
    const feed = await fetch(gdeltUrl.toString(), { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(9000) });
    if (!feed.ok) return json({ error: 'news_provider_unavailable', detail: `News provider returned ${feed.status}.` }, 502);
    raw = await feed.json() as { articles?: GdeltArticle[] };
  } catch {
    return json({ error: 'news_provider_unavailable', detail: 'The public news feed could not be reached. Please retry.' }, 502);
  }

  const seen = new Set<string>();
  const items: NewsItem[] = (Array.isArray(raw.articles) ? raw.articles : []).flatMap((article) => {
    if (!article.title || !article.url) return [];
    let parsed: URL;
    try { parsed = new URL(article.url); } catch { return []; }
    if (parsed.protocol !== 'https:' || seen.has(parsed.href)) return [];
    seen.add(parsed.href);
    const date = article.seendate && /^\d{14}$/.test(article.seendate)
      ? `${article.seendate.slice(0,4)}-${article.seendate.slice(4,6)}-${article.seendate.slice(6,8)}T${article.seendate.slice(8,10)}:${article.seendate.slice(10,12)}:${article.seendate.slice(12,14)}Z`
      : null;
    return [{ id: crypto.randomUUID(), title: article.title.slice(0, 320), url: parsed.href, publishedAt: date, source: (article.domain || parsed.hostname).slice(0, 120), country: (article.sourcecountry || '').slice(0, 80), image: article.socialimage?.startsWith('https://') ? article.socialimage : null, category: topic }];
  }).sort((left, right) => (right.publishedAt ? Date.parse(right.publishedAt) : 0) - (left.publishedAt ? Date.parse(left.publishedAt) : 0)).slice(0, 25);

  let analysis: NewsAnalysis = fallbackExplanation(items);
  let aiAvailable = false;
  if (env.OPENAI_API_KEY && items.length) {
    try {
      analysis = await explainWithAI(items, env.OPENAI_API_KEY, env.OPENAI_NEWS_MODEL || 'gpt-4.1-mini');
      aiAvailable = true;
    } catch (error) {
      console.error('News AI analysis failed:', error);
      analysis = fallbackExplanation(items);
    }
  }
  const byId = new Map((analysis.articles || []).map((entry) => [entry.id, entry]));
  const articles = items.map((item) => ({ ...item, analysis: byId.get(item.id) || fallbackExplanation([item]).articles[0] }));
  let calendarSignals: CalendarSignal[] = [];
  let calendarAiAvailable = false;
  if (env.OPENAI_API_KEY && calendarEvents.length) {
    try {
      calendarSignals = await analyzeReleasedCalendarEvents(calendarEvents, env.OPENAI_API_KEY, env.OPENAI_NEWS_MODEL || 'gpt-4.1-mini');
      calendarAiAvailable = true;
    } catch (error) {
      console.error('Released calendar analysis failed:', error);
    }
  }
  return json({
    articles,
    calendar: {
      events: calendarEvents,
      signals: calendarSignals,
      aiAvailable: calendarAiAvailable,
      fetchedAt: calendarFetchedAt || null,
      error: calendarError || null,
      timezone: 'Africa/Nairobi',
      signalNote: 'News signals are fundamental bias only. They do not include entry, stop-loss or take-profit levels and require live price-action confirmation.',
    },
    marketSummary: analysis.marketSummary || 'Review the latest reports and wait for price confirmation.',
    aiAvailable,
    provider: 'GDELT',
    fetchedAt: new Date().toISOString(),
    disclaimer: 'News analysis is informational, can be incomplete or delayed, and is not a trade instruction. Confirm market reaction, price action and risk independently.',
  }, 200, 'private, max-age=60, stale-while-revalidate=120');
};
