type NewsEnv = { OPENAI_API_KEY?: string; OPENAI_NEWS_MODEL?: string; APPWRITE_PROJECT_ID?: string };
type GdeltArticle = { url?: string; title?: string; seendate?: string; domain?: string; sourcecountry?: string; language?: string; socialimage?: string };
type NewsItem = { id: string; title: string; url: string; publishedAt: string | null; source: string; country: string; image: string | null; category: string; };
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
  return json({
    articles,
    marketSummary: analysis.marketSummary || 'Review the latest reports and wait for price confirmation.',
    aiAvailable,
    provider: 'GDELT',
    fetchedAt: new Date().toISOString(),
    disclaimer: 'News analysis is informational, can be incomplete or delayed, and is not a trade instruction. Confirm market reaction, price action and risk independently.',
  }, 200, 'private, max-age=60, stale-while-revalidate=120');
};
