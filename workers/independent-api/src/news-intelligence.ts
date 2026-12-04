type NewsEnv = { APPWRITE_ENDPOINT: string; APPWRITE_PROJECT_ID: string; OPENAI_API_KEY?: string; OPENAI_NEWS_MODEL?: string; };
type CalendarEvent = { id: string; ts: number; time: string; currency: string; impact: string; title: string; forecast: string; previous: string; actual: string; status: string; moved_from?: string; period?: string; confidence?: string; };

function parseGdeltDate(value?: string | null): string | null {
  if (!value) return null;
  const compact = value.trim().match(/^(\d{8})T(\d{6})Z?$/);
  if (compact) {
    const digits = compact[1] + compact[2];
    const year = Number(digits.slice(0, 4));
    const month = Number(digits.slice(4, 6)) - 1;
    const day = Number(digits.slice(6, 8));
    const hour = Number(digits.slice(8, 10));
    const minute = Number(digits.slice(10, 12));
    const second = Number(digits.slice(12, 14));
    const date = new Date(Date.UTC(year, month, day, hour, minute, second));
    if (date.getUTCFullYear() === year && date.getUTCMonth() === month && date.getUTCDate() === day) return date.toISOString();
    return null;
  }
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

function xmlText(value: string) {
  return value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();
}
function parseGoogleNews(xml: string, topic: string) {
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].slice(0, 25);
  return items.flatMap((match) => {
    const block = match[1];
    const field = (name: string) => xmlText(block.match(new RegExp("<" + name + ">([\\s\\S]*?)</" + name + ">", "i"))?.[1] || "");
    const title = field("title");
    const rawLink = field("link");
    const pubDate = field("pubDate");
    if (!title || !rawLink) return [];
    let url: URL;
    try { url = new URL(rawLink); } catch { return []; }
    if (url.protocol !== "https:") return [];
    const publishedAt = pubDate && Number.isFinite(Date.parse(pubDate)) ? new Date(pubDate).toISOString() : null;
    const sourceTag = block.match(/<source\b[^>]*>([\s\S]*?)<\/source>/i)?.[1] || "";
    const source = xmlText(sourceTag.replace(/<[^>]+>/g, "")) || url.hostname;
    const now = Date.now();
    if (publishedAt && (Date.parse(publishedAt) < now - 72 * 60 * 60 * 1000 || Date.parse(publishedAt) > now + 10 * 60 * 1000)) return [];
    return [{ id: url.href, title: title.slice(0, 320), url: url.href, publishedAt, source: source.slice(0,120), country: "", image: null, category: topic,
      analysis: { explanation: "This is a news headline from a backup public feed. Open the report and verify it against another reliable source; a headline alone does not establish market direction.", impact: "neutral", confidence: "low", affectedAssets: [], tradingBias: "WAIT", catalysts: ["Read the full report", "Confirm the live price reaction"], riskNote: "Backup headline feed. No directional trading edge is established." } }];
  });
}

const json = (body: unknown, status = 200, cors: HeadersInit = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store", "x-content-type-options": "nosniff", ...cors } });

type NewsArticle = {
  id: string; title: string; url: string; publishedAt: string | null; source: string;
  country: string; image: string | null; category: string;
  analysis: { explanation: string; impact: string; confidence: string; affectedAssets: string[]; tradingBias: string; catalysts: string[]; riskNote: string };
};
type HeadlineAnalysis = {
  marketSummary: string;
  articles: Array<{ id: string; explanation: string; impact: string; confidence: string; affectedAssets: string[]; tradingBias: string; catalysts: string[]; riskNote: string }>;
};
type CalendarSignal = { eventId: string; bias: "BUY" | "SELL" | "WAIT"; confidence: "low" | "medium" | "high"; affectedAssets: string[]; explanation: string; surprise: string; caution: string };

function safeHeadlineAnalysis(article: NewsArticle) {
  return { id: article.id, explanation: "Review the linked report and confirm it against another reliable source. A headline alone does not establish the likely direction or size of a market move.", impact: "neutral", confidence: "low", affectedAssets: [], tradingBias: "WAIT", catalysts: ["Verify the full report", "Check live price reaction and liquidity"], riskNote: "Headline-only assessment. No directional edge is established." };
}
async function callOpenAI(apiKey: string, model: string, system: string, input: unknown, timeoutMs = 12000): Promise<string> {
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { authorization: "Bearer " + apiKey, "content-type": "application/json" },
    body: JSON.stringify({ model, temperature: 0.1, response_format: { type: "json_object" }, messages: [
      { role: "system", content: system }, { role: "user", content: JSON.stringify(input) },
    ] }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error("OpenAI analysis returned " + response.status);
  const payload = await response.json() as { choices?: Array<{ message?: { content?: string } }> };
  const value = payload.choices?.[0]?.message?.content;
  if (!value) throw new Error("OpenAI analysis returned an empty response");
  return value;
}
async function analyzeHeadlines(items: NewsArticle[], apiKey: string, model: string): Promise<HeadlineAnalysis> {
  const input = items.slice(0, 12).map(item => ({ id: item.id, headline: item.title, source: item.source, publishedAt: item.publishedAt }));
  const content = await callOpenAI(apiKey, model,
    "You are a cautious financial-news analyst. Use only the supplied headlines and metadata; do not invent facts, prices, events, or causal links. A headline alone is weak evidence. Return JSON with marketSummary (string) and articles (array of objects with id, explanation, impact [bullish|bearish|mixed|neutral], confidence [low|medium|high], affectedAssets (string array), tradingBias [BUY|SELL|WAIT], catalysts (string array), riskNote (string)). Default to WAIT and low confidence when evidence is incomplete, ambiguous, already priced in, or lacks a defensible link. BUY/SELL means fundamental context only, never an entry instruction. Never invent levels or guarantee a prediction.",
    input);
  const parsed = JSON.parse(content) as Partial<HeadlineAnalysis>;
  if (typeof parsed.marketSummary !== "string" || !Array.isArray(parsed.articles)) throw new Error("Headline analysis response is incomplete");
  const allowed = new Set(items.slice(0, 12).map(item => item.id));
  return {
    marketSummary: parsed.marketSummary.slice(0, 1200),
    articles: parsed.articles.filter(item => item && typeof item.id === "string" && allowed.has(item.id)).map(item => ({
      id: item.id, explanation: String(item.explanation || "").slice(0, 900),
      impact: ["bullish", "bearish", "mixed", "neutral"].includes(String(item.impact)) ? String(item.impact) : "neutral",
      confidence: ["low", "medium", "high"].includes(String(item.confidence)) ? String(item.confidence) : "low",
      affectedAssets: Array.isArray(item.affectedAssets) ? item.affectedAssets.slice(0, 6).map(String) : [],
      tradingBias: ["BUY", "SELL"].includes(String(item.tradingBias)) ? String(item.tradingBias) : "WAIT",
      catalysts: Array.isArray(item.catalysts) ? item.catalysts.slice(0, 4).map(String) : [],
      riskNote: String(item.riskNote || "Confirm the full source and live market reaction.").slice(0, 400),
    })),
  };
}
async function analyzeReleasedEvents(events: CalendarEvent[], apiKey: string, model: string): Promise<CalendarSignal[]> {
  const eligible = events.filter(event => event.actual?.trim() && event.forecast?.trim() && event.impact !== "holiday").sort((a,b) => b.ts-a.ts).slice(0,12);
  if (!eligible.length) return [];
  const content = await callOpenAI(apiKey, model,
    "You are a cautious macroeconomic analyst. Analyze ONLY releases with actual and forecast values. Compare actual with consensus, previous value, what the indicator measures, and likely first-order currency implications. Higher inflation is not automatically bullish for a currency. Return JSON {signals:[{eventId,bias,confidence,affectedAssets,explanation,surprise,caution}]}. bias must be BUY, SELL, or WAIT and describes fundamental bias for the named assets, not a trade entry. Map currencies to liquid symbols only when defensible (USD: EURUSD, GBPUSD, USDJPY, XAUUSD; EUR: EURUSD, EURJPY; GBP: GBPUSD, EURGBP; JPY: USDJPY, EURJPY; AUD: AUDUSD, AUDJPY; NZD: NZDUSD; CAD: USDCAD, CADJPY; CHF: USDCHF, EURCHF; CNY: USDCNH). If ambiguous, mixed, already priced in, or unsupported, use WAIT and low confidence. Do not invent prices or levels.",
    eligible.map(event => ({ eventId: event.id, title: event.title, currency: event.currency, impact: event.impact, actual: event.actual, forecast: event.forecast, previous: event.previous, time: event.time })));
  const parsed = JSON.parse(content) as { signals?: Array<Partial<CalendarSignal>> };
  if (!Array.isArray(parsed.signals)) throw new Error("Calendar analysis response is incomplete");
  const allowed = new Set(eligible.map(event => event.id));
  return parsed.signals.filter(signal => typeof signal.eventId === "string" && allowed.has(signal.eventId)).map(signal => ({
    eventId: signal.eventId!, bias: signal.bias === "BUY" || signal.bias === "SELL" ? signal.bias : "WAIT",
    confidence: signal.confidence === "high" || signal.confidence === "medium" ? signal.confidence : "low",
    affectedAssets: Array.isArray(signal.affectedAssets) ? signal.affectedAssets.slice(0,5).map(String) : [],
    explanation: String(signal.explanation || "The release does not establish a clear directional edge.").slice(0,700),
    surprise: String(signal.surprise || "Not established").slice(0,180),
    caution: String(signal.caution || "Wait for live market reaction and technical confirmation.").slice(0,300),
  }));
}



/** Official BLS schedule fallback for the monthly Employment Situation/NFP release. */
async function fetchOfficialNfpSchedule(now = new Date()): Promise<CalendarEvent | null> {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  try {
    const response = await fetch(`https://www.bls.gov/schedule/${year}/${month}_sched_list.htm`, {
      headers: { accept: "text/html" }, signal: AbortSignal.timeout(6500),
    });
    if (!response.ok) return null;
    const html = await response.text();
    const text = html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ");
    const match = text.match(/(Monday|Tuesday|Wednesday|Thursday|Friday),\s+([A-Za-z]+)\s+(\d{1,2}),\s+(\d{4})\s+(\d{1,2}:\d{2})\s*(AM|PM)\s+Employment Situation for\s+([A-Za-z]+)\s+(\d{4})/i);
    if (!match) return null;
    const [, , monthName, dayText, yearText, timeText, ampm, referenceMonth, referenceYear] = match;
    const date = new Date(`${monthName} ${dayText}, ${yearText} 00:00:00 UTC`);
    if (!Number.isFinite(date.getTime())) return null;
    const [parsedHour, minute] = timeText.split(":").map(Number);
    let hour = parsedHour;
    if (ampm.toUpperCase() === "PM" && hour !== 12) hour += 12;
    if (ampm.toUpperCase() === "AM" && hour === 12) hour = 0;
    const utcGuess = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), hour, minute);
    const easternParts = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(new Date(utcGuess));
    const part = (key: string) => Number(easternParts.find(item => item.type === key)?.value);
    const easternAsUtc = Date.UTC(part("year"), part("month") - 1, part("day"), part("hour"), part("minute"));
    const ts = Math.floor((utcGuess - (easternAsUtc - utcGuess)) / 1000);
    const releaseDate = new Date(ts * 1000);
    if (releaseDate.getTime() < now.getTime() - 6 * 60 * 60 * 1000 || releaseDate.getTime() > now.getTime() + 8 * 24 * 60 * 60 * 1000) return null;
    const iso = releaseDate.toISOString();
    return {
      id: `bls-employment-situation-${referenceYear}-${referenceMonth.toLowerCase()}`,
      ts, time: iso, currency: "USD", impact: "high",
      title: `Employment Situation (Nonfarm Payrolls) · ${referenceMonth} ${referenceYear}`,
      forecast: "", previous: "", actual: "", status: "scheduled",
      period: `${referenceMonth} ${referenceYear}`, confidence: "official",
    };
  } catch {
    return null;
  }
}

export async function handleNewsIntelligence(request: Request, env: NewsEnv, cors: HeadersInit): Promise<Response> {
  const authorization = request.headers.get("authorization") || "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) return json({ error: "sign_in_required", detail: "Please sign in again to view member news." }, 401, cors);
  const endpoint = env.APPWRITE_ENDPOINT.replace(/\/$/, "");
  let accountResponse: Response;
  try {
    accountResponse = await fetch(`${endpoint}/account`, {
      headers: { "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, "X-Appwrite-JWT": match[1], accept: "application/json" },
      signal: AbortSignal.timeout(7000),
    });
  } catch { return json({ error: "membership_verification_unavailable" }, 503, cors); }
  if (!accountResponse.ok) return json({ error: "sign_in_required", detail: "Your sign-in could not be verified. Please sign in again." }, 401, cors);
  const account = await accountResponse.json() as { $id?: string };
  if (!account.$id) return json({ error: "sign_in_required" }, 401, cors);
  let membershipResponse: Response;
  try {
    membershipResponse = await fetch("https://supertechai-independent-api.mikedavid45.workers.dev/api/membership/status", {
      headers: { authorization: `Bearer ${match[1]}`, accept: "application/json" },
      signal: AbortSignal.timeout(7000),
    });
  } catch { return json({ error: "membership_verification_unavailable" }, 503, cors); }
  if (!membershipResponse.ok) return json({ error: "membership_verification_unavailable" }, 503, cors);
  const membership = await membershipResponse.json() as { approved?: boolean; status?: string };
  if (membership.approved !== true || membership.status !== "approved") return json({ error: "approved_membership_required", detail: "An approved membership is required to view News Intelligence." }, 403, cors);

  const url = new URL(request.url);
  const topic = (url.searchParams.get("topic") || "all").toLowerCase();
  const topics: Record<string, string> = {
    all: "(cryptocurrency OR bitcoin OR ethereum OR forex OR currency OR inflation OR interest rates OR central bank OR stock market OR oil OR gold OR employment OR jobs OR payroll OR nonfarm OR NFP OR unemployment)",
    crypto: "(cryptocurrency OR bitcoin OR ethereum OR crypto exchange OR digital assets)",
    forex: "(forex OR foreign exchange OR currency OR dollar OR euro OR yen OR central bank OR nonfarm payroll OR NFP OR employment report OR unemployment)",
    macro: "(inflation OR interest rates OR central bank OR Federal Reserve OR monetary policy OR GDP OR nonfarm payroll OR NFP OR jobs report OR employment OR unemployment OR labor market)",
    equities: "(stock market OR equities OR Nasdaq OR S&P 500 OR earnings OR shares)",
    commodities: "(gold OR crude oil OR natural gas OR copper OR commodities)",
  };
  const calendarPromise = (async () => {
    try {
      const target = new URL("https://showmytrades.com/api/public/calendar/v1");
      target.searchParams.set("impact", "high,medium,low"); target.searchParams.set("days", "7"); target.searchParams.set("format", "json");
      const response = await fetch(target, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(9000) });
      if (!response.ok) throw new Error(`Calendar provider returned ${response.status}`);
      const payload = await response.json() as Record<string, unknown>;
      const raw = Array.isArray(payload) ? payload : Array.isArray(payload.events) ? payload.events : Array.isArray(payload.data) ? payload.data : Array.isArray(payload.results) ? payload.results : Array.isArray(payload.calendar) ? payload.calendar : [];
      const events = raw.flatMap((value, index) => {
        if (!value || typeof value !== "object") return [];
        const e = value as Record<string, unknown>;
        const rawTime = e.time ?? e.datetime ?? e.date ?? e.timestamp ?? e.ts;
        const parsedTime = typeof rawTime === "number" ? (rawTime > 1e12 ? Math.floor(rawTime / 1000) : rawTime) : typeof rawTime === "string" ? Math.floor(Date.parse(rawTime) / 1000) : NaN;
        const title = String(e.title ?? e.event ?? e.name ?? "").trim();
        const currency = String(e.currency ?? e.country ?? e.ccy ?? "").trim().toUpperCase();
        if (!title || !currency || !Number.isFinite(parsedTime)) return [];
        const impactRaw = String(e.impact ?? e.importance ?? "low").toLowerCase();
        const impact = impactRaw.includes("high") || impactRaw === "3" ? "high" : impactRaw.includes("med") || impactRaw === "2" ? "medium" : impactRaw.includes("holiday") ? "holiday" : "low";
        const iso = new Date(parsedTime * 1000).toISOString();
        return [{ id: String(e.id ?? e.event_id ?? `${currency}-${parsedTime}-${index}`), ts: parsedTime, time: iso, currency, impact, title, forecast: String(e.forecast ?? e.consensus ?? ""), previous: String(e.previous ?? ""), actual: String(e.actual ?? ""), status: String(e.status ?? "scheduled"), moved_from: String(e.moved_from ?? "") || undefined, period: String(e.period ?? "") || undefined, confidence: String(e.confidence ?? "") || undefined } satisfies CalendarEvent];
      }).sort((a,b) => a.ts-b.ts).slice(0,250);
      const hasEmploymentRelease = events.some(event => /employment situation|non.?farm payroll|\bnfp\b/i.test(event.title));
      if (!hasEmploymentRelease) {
        const officialNfp = await fetchOfficialNfpSchedule();
        if (officialNfp) events.push(officialNfp);
      }
      if (!events.length) throw new Error("Calendar provider returned no events in a recognised format.");
      return { events: events.sort((a,b) => a.ts-b.ts).slice(0,250), fetchedAt: String(payload.generated_at ?? payload.updated_at ?? new Date().toISOString()), error: null as string | null };
    } catch (e) {
      const officialNfp = await fetchOfficialNfpSchedule();
      return { events: officialNfp ? [officialNfp] : [] as CalendarEvent[], fetchedAt: officialNfp ? new Date().toISOString() : null, error: officialNfp ? null : (e instanceof Error ? e.message : "Economic calendar is temporarily unavailable.") };
    }
  })();
  const newsPromise = (async () => {
    const target = new URL("https://api.gdeltproject.org/api/v2/doc/doc");
    target.searchParams.set("query", topics[topic] || topics.all); target.searchParams.set("mode", "ArtList"); target.searchParams.set("format", "json"); target.searchParams.set("maxrecords", "30"); target.searchParams.set("sort", "HybridRel"); target.searchParams.set("timespan", "24h");
    try {
      const response = await fetch(target, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(7000) });
      if (!response.ok) throw new Error(`GDELT returned ${response.status}`);
      const payload = await response.json() as { articles?: Array<{ url?: string; title?: string; seendate?: string; domain?: string; sourcecountry?: string; socialimage?: string }> };
      const seen = new Set<string>();
      const articles = (Array.isArray(payload.articles) ? payload.articles : []).flatMap(item => {
        if (!item.title || !item.url) return [];
        let parsed: URL; try { parsed = new URL(item.url); } catch { return []; }
        if (parsed.protocol !== "https:" || seen.has(parsed.href)) return [];
        seen.add(parsed.href);
        const publishedAt = parseGdeltDate(item.seendate);
        return [{ id: parsed.href, title: item.title.slice(0,320), url: parsed.href, publishedAt, source: (item.domain || parsed.hostname).slice(0,120), country: (item.sourcecountry || "").slice(0,80), image: item.socialimage?.startsWith("https://") ? item.socialimage : null, category: topic, analysis: { explanation: "Review the linked report and confirm the details against another reliable source. A headline alone does not establish the likely direction or size of a market move.", impact: "neutral", confidence: "low", affectedAssets: [], tradingBias: "WAIT", catalysts: ["Verify the full report", "Check live price reaction and liquidity"], riskNote: "Headline-only assessment. No directional edge is established." } }];
      }).sort((a,b) => (b.publishedAt ? Date.parse(b.publishedAt) : 0) - (a.publishedAt ? Date.parse(a.publishedAt) : 0)).slice(0,25);
      if (articles.length) return { articles, source: "GDELT", error: null as string | null };
      throw new Error("GDELT returned no usable headlines");
    } catch (primaryError) {
      try {
        const rss = new URL("https://news.google.com/rss/search");
        const backupQueries: Record<string, string> = {
          all: "financial markets forex crypto gold economy",
          crypto: "cryptocurrency bitcoin ethereum crypto exchange",
          forex: "forex foreign exchange currency dollar euro yen central bank",
          macro: "inflation interest rates central bank Federal Reserve GDP",
          equities: "stock market equities Nasdaq S&P 500 earnings shares",
          commodities: "gold crude oil natural gas copper commodities",
        };
        rss.searchParams.set("q", (backupQueries[topic] || backupQueries.all) + " when:1d");
        rss.searchParams.set("hl", "en-US"); rss.searchParams.set("gl", "US"); rss.searchParams.set("ceid", "US:en");
        const response = await fetch(rss, { headers: { accept: "application/rss+xml, application/xml, text/xml" }, signal: AbortSignal.timeout(7000) });
        if (!response.ok) throw new Error(`Backup news feed returned ${response.status}`);
        const articles = parseGoogleNews(await response.text(), topic);
        if (!articles.length) throw new Error("Backup news feed returned no usable headlines");
        return { articles, source: "Google News RSS backup", error: null as string | null };
      } catch (backupError) {
        return { articles: [] as unknown[], source: "Unavailable", error: `${primaryError instanceof Error ? primaryError.message : "Primary news feed failed"}; ${backupError instanceof Error ? backupError.message : "Backup news feed failed"}` };
      }
    }
  })();
  const [calendar, news] = await Promise.all([calendarPromise, newsPromise]);
  const articles = news.articles as NewsArticle[];
  const model = env.OPENAI_NEWS_MODEL || "gpt-4.1-mini";
  let aiAvailable = false;
  let marketSummary = news.error
    ? "Both public headline feeds are temporarily unavailable. The economic calendar remains available below when its source responds."
    : env.OPENAI_API_KEY
      ? `Latest public market headlines are shown below (${news.source}). The AI briefing is processing the available evidence; headline-only assessments remain neutral until analysis completes.`
      : `Latest public market headlines are shown below (${news.source}). AI analysis is not enabled on the independent Worker; treat reports as context and verify the full source before drawing a conclusion.`;
  let calendarSignals: CalendarSignal[] = [];
  let calendarAiAvailable = false;
  if (env.OPENAI_API_KEY) {
    const [headlineResult, calendarResult] = await Promise.all([
      (async () => {
        if (!articles.length) return null;
        try {
          return await analyzeHeadlines(articles, env.OPENAI_API_KEY!, model);
        } catch (error) {
          console.warn("News headline AI analysis failed:", error instanceof Error ? error.message : "unknown_error");
          return null;
        }
      })(),
      (async () => {
        if (!calendar.events.length) return [];
        try {
          return await analyzeReleasedEvents(calendar.events, env.OPENAI_API_KEY!, model);
        } catch (error) {
          console.warn("Released calendar AI analysis failed:", error instanceof Error ? error.message : "unknown_error");
          return [];
        }
      })(),
    ]);
    if (headlineResult) {
      const byId = new Map(headlineResult.articles.map(item => [item.id, item]));
      for (const article of articles) article.analysis = byId.get(article.id) || safeHeadlineAnalysis(article);
      marketSummary = headlineResult.marketSummary;
      aiAvailable = headlineResult.articles.length > 0;
    } else {
      for (const article of articles) article.analysis = safeHeadlineAnalysis(article);
      if (!news.error) marketSummary = "Headlines are live, but the AI briefing is temporarily unavailable. Open the original reports and verify market reaction; no directional call is being made.";
    }
    calendarSignals = calendarResult;
    calendarAiAvailable = calendarSignals.length > 0;
  }
  return json({
    articles,
    newsSource: news.source,
    marketSummary,
    aiAvailable, fetchedAt: new Date().toISOString(),
    disclaimer: "News analysis is informational, can be incomplete or delayed, and is not a trade instruction. Confirm market reaction, price action and risk independently.",
    feedError: news.error,
    calendar: { events: calendar.events, signals: calendarSignals, aiAvailable: calendarAiAvailable, fetchedAt: calendar.fetchedAt, error: calendar.error, timezone: "Africa/Nairobi", signalNote: "Calendar signals describe fundamental context only. They do not provide entry, stop-loss or take-profit levels; confirm with live price action and technical structure." },
  }, 200, cors);
}

// Release trigger: publish the verified NFP calendar fallback with the Appwrite release.
