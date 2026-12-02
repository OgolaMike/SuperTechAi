type Env = { OPENAI_API_KEY?: string; NEWS_AI_MODEL?: string };
type Context = { request: Request; env: Env };
type NewsItem = {
  id: string; title: string; source: string; url: string; publishedAt: string;
  summary: string; category: string; assets: string[];
  impact: 'HIGH' | 'MEDIUM' | 'LOW'; direction: 'BUY' | 'SELL' | 'WAIT';
  confidence: number; explanation: string; watchFor: string;
};
const FEEDS = [
  { name: 'CoinDesk', url: 'https://www.coindesk.com/arc/outboundfeeds/rss/', category: 'Crypto' },
  { name: 'Cointelegraph', url: 'https://cointelegraph.com/rss', category: 'Crypto' },
  { name: 'CNBC Economy', url: 'https://www.cnbc.com/id/20910258/device/rss/rss.html', category: 'Forex & macro' },
  { name: 'Federal Reserve', url: 'https://www.federalreserve.gov/feeds/press_all.xml', category: 'Forex & macro' },
  { name: 'European Central Bank', url: 'https://www.ecb.europa.eu/rss/press.html', category: 'Forex & macro' },
  { name: 'US EIA', url: 'https://www.eia.gov/rss/todayinenergy.xml', category: 'Commodities' },
  { name: 'CNBC World', url: 'https://www.cnbc.com/id/100727362/device/rss/rss.html', category: 'Geopolitics' },
];
const clean = (value: string) => value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
const tag = (xml: string, name: string) => {
  const match = xml.match(new RegExp('<(?:\\w+:)?' + name + '(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:\\w+:)?' + name + '>', 'i'));
  return match ? clean(match[1]) : '';
};
const extractItems = (xml: string, source: string, category: string): NewsItem[] => {
  const blocks = [...xml.matchAll(/<(item|entry)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi)].slice(0, 12);
  return blocks.map((match) => {
    const body = match[2];
    const linkTag = body.match(/<link(?:\s[^>]*)?>([\s\S]*?)<\/link>/i);
    const linkAttr = body.match(/<link[^>]+href=["']([^"']+)["']/i);
    const link = clean(linkTag?.[1] || linkAttr?.[1] || '');
    const title = tag(body, 'title');
    const summary = tag(body, 'description') || tag(body, 'summary') || tag(body, 'content');
    const publishedAt = tag(body, 'pubDate') || tag(body, 'published') || tag(body, 'updated') || new Date().toISOString();
    const id = link || title;
    return { id, title, source, url: link, publishedAt, summary: summary.slice(0, 500), category, assets: [], impact: 'LOW', direction: 'WAIT', confidence: 0, explanation: 'AI interpretation is not available for this headline yet.', watchFor: 'Wait for price confirmation on the chart.' } as NewsItem;
  }).filter((item) => item.title && item.url);
};
async function readNews(): Promise<NewsItem[]> {
  const results = await Promise.all(FEEDS.map(async (feed) => {
    try {
      const response = await fetch(feed.url, { headers: { 'User-Agent': 'SuperTechAI-News/1.0', Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml' }, signal: AbortSignal.timeout(8500) });
      if (!response.ok) return [];
      return extractItems(await response.text(), feed.name, feed.category);
    } catch { return []; }
  }));
  const seen = new Set<string>();
  return results.flat().filter((item) => {
    const key = item.url || item.title;
    if (seen.has(key)) return false;
    seen.add(key); return true;
  }).sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)).slice(0, 30);
}
async function interpret(items: NewsItem[], key: string, model: string): Promise<NewsItem[]> {
  if (!key || !items.length) return items;
  const prompt = items.map((item, index) => ({ index, title: item.title, summary: item.summary, source: item.source, category: item.category }));
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, temperature: 0.2, response_format: { type: 'json_object' }, messages: [
      { role: 'system', content: 'You are a cautious financial news analyst. Analyze only the supplied headlines and summaries. Never invent facts or claim certainty. Return JSON {"items":[{"index":0,"impact":"HIGH|MEDIUM|LOW","direction":"BUY|SELL|WAIT","confidence":0-100,"assets":["BTC","ETH","EURUSD","XAUUSD","OIL","USD"],"explanation":"2 concise sentences explaining what happened and plausible market relevance","watchFor":"one specific confirmation or risk to monitor"}]}. Direction is a short-horizon directional bias, not a trade instruction. Use WAIT when impact is unclear, mixed, stale, or not clearly tradable. Confidence must reflect evidence quality. Do not infer price action from headlines alone.' },
      { role: 'user', content: JSON.stringify(prompt) },
    ] }),
  });
  if (!response.ok) throw new Error('AI analysis service unavailable');
  const payload = await response.json() as { choices?: Array<{ message?: { content?: string } }> };
  const parsed = JSON.parse(payload.choices?.[0]?.message?.content || '{"items":[]}') as { items?: Array<{ index: number; impact: NewsItem['impact']; direction: NewsItem['direction']; confidence: number; assets: string[]; explanation: string; watchFor: string }> };
  return items.map((item, index) => {
    const analysis = parsed.items?.find((entry) => entry.index === index);
    if (!analysis) return item;
    return { ...item, impact: ['HIGH','MEDIUM','LOW'].includes(analysis.impact) ? analysis.impact : 'LOW',
      direction: ['BUY','SELL','WAIT'].includes(analysis.direction) ? analysis.direction : 'WAIT',
      confidence: Math.max(0, Math.min(100, Number(analysis.confidence) || 0)),
      assets: Array.isArray(analysis.assets) ? analysis.assets.slice(0, 5) : [],
      explanation: String(analysis.explanation || 'No reliable interpretation available.').slice(0, 500),
      watchFor: String(analysis.watchFor || 'Wait for technical confirmation.').slice(0, 250) };
  });
}
export async function onRequestGet({ request, env }: Context): Promise<Response> {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store' };
  const cookie = request.headers.get('cookie') || '';
  if (!cookie) return Response.json({ error: 'Sign in to view News Intelligence.' }, { status: 401, headers });
  const account = await fetch('https://fra.cloud.appwrite.io/v1/account', { headers: { cookie, 'X-Appwrite-Project': '6b06de46003dde834eb6' } }).catch(() => null);
  if (!account?.ok) return Response.json({ error: 'Your session could not be verified. Please sign in again.' }, { status: 401, headers });
  try {
    const items = await readNews();
    const analyzed = env.OPENAI_API_KEY ? await interpret(items, env.OPENAI_API_KEY, env.NEWS_AI_MODEL || 'gpt-4.1-mini').catch(() => items) : items;
    return Response.json({ items: analyzed, generatedAt: new Date().toISOString(), aiAvailable: Boolean(env.OPENAI_API_KEY && analyzed.some((item) => item.confidence > 0)) }, { headers });
  } catch {
    return Response.json({ error: 'News feeds are temporarily unavailable. Please try again shortly.' }, { status: 503, headers });
  }
}
