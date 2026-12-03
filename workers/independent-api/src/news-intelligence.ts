type NewsEnv = { APPWRITE_ENDPOINT: string; APPWRITE_PROJECT_ID: string; };
type CalendarEvent = { id: string; ts: number; time: string; currency: string; impact: string; title: string; forecast: string; previous: string; actual: string; status: string; };

function xmlText(value: string) {
  return value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();
}
function parseGoogleNews(xml: string, topic: string) {
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].slice(0, 25);
  return items.flatMap((match) => {
    const block = match[1];
    const field = (name: string) => xmlText(block.match(new RegExp("<" + name + ">([\\s\\S]*?)<\/" + name + ">", "i"))?.[1] || "");
    const title = field("title");
    const rawLink = field("link");
    const pubDate = field("pubDate");
    if (!title || !rawLink) return [];
    let url: URL;
    try { url = new URL(rawLink); } catch { return []; }
    if (url.protocol !== "https:") return [];
    const publishedAt = pubDate && Number.isFinite(Date.parse(pubDate)) ? new Date(pubDate).toISOString() : null;
    const source = field("source") || url.hostname;
    return [{ id: url.href, title: title.slice(0, 320), url: url.href, publishedAt, source: source.slice(0,120), country: "", image: null, category: topic,
      analysis: { explanation: "This is a news headline from a backup public feed. Open the report and verify it against another reliable source; a headline alone does not establish market direction.", impact: "neutral", confidence: "low", affectedAssets: [], tradingBias: "WAIT", catalysts: ["Read the full report", "Confirm the live price reaction"], riskNote: "Backup headline feed. No directional trading edge is established." } }];
  });
}

const json = (body: unknown, status = 200, cors: HeadersInit = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store", "x-content-type-options": "nosniff", ...cors } });

export async function handleNewsIntelligence(request: Request, env: NewsEnv, cors: HeadersInit): Promise<Response> {
  const cookie = request.headers.get("cookie") || "";
  if (!cookie) return json({ error: "sign_in_required", detail: "Please sign in again to view member news." }, 401, cors);
  const endpoint = env.APPWRITE_ENDPOINT.replace(/\/$/, "");
  let accountResponse: Response;
  try {
    accountResponse = await fetch(`${endpoint}/account`, { headers: { "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, cookie, accept: "application/json" }, signal: AbortSignal.timeout(7000) });
  } catch { return json({ error: "membership_verification_unavailable" }, 503, cors); }
  if (!accountResponse.ok) return json({ error: "sign_in_required", detail: "Please sign in again to view member news." }, 401, cors);
  const account = await accountResponse.json() as { $id?: string };
  if (!account.$id) return json({ error: "sign_in_required" }, 401, cors);
  let jwtResponse: Response;
  try {
    jwtResponse = await fetch(`${endpoint}/account/jwts`, { method: "POST", headers: { "X-Appwrite-Project": env.APPWRITE_PROJECT_ID, cookie, "content-type": "application/json", accept: "application/json" }, body: "{}", signal: AbortSignal.timeout(7000) });
  } catch { return json({ error: "membership_verification_unavailable" }, 503, cors); }
  if (!jwtResponse.ok) return json({ error: "membership_verification_unavailable" }, 503, cors);
  const jwt = await jwtResponse.json() as { jwt?: string };
  if (!jwt.jwt) return json({ error: "membership_verification_unavailable" }, 503, cors);
  let membershipResponse: Response;
  try {
    membershipResponse = await fetch("https://supertechai-independent-api.mikedavid45.workers.dev/api/membership/status", { headers: { authorization: `Bearer ${jwt.jwt}`, accept: "application/json" }, signal: AbortSignal.timeout(7000) });
  } catch { return json({ error: "membership_verification_unavailable" }, 503, cors); }
  if (!membershipResponse.ok) return json({ error: "membership_verification_unavailable" }, 503, cors);
  const membership = await membershipResponse.json() as { approved?: boolean; status?: string };
  if (membership.approved !== true || membership.status !== "approved") return json({ error: "approved_membership_required", detail: "An approved membership is required to view News Intelligence." }, 403, cors);

  const url = new URL(request.url);
  const topic = (url.searchParams.get("topic") || "all").toLowerCase();
  const topics: Record<string, string> = {
    all: "(cryptocurrency OR bitcoin OR ethereum OR forex OR currency OR inflation OR interest rates OR central bank OR stock market OR oil OR gold)",
    crypto: "(cryptocurrency OR bitcoin OR ethereum OR crypto exchange OR digital assets)",
    forex: "(forex OR foreign exchange OR currency OR dollar OR euro OR yen OR central bank)",
    macro: "(inflation OR interest rates OR central bank OR Federal Reserve OR monetary policy OR GDP)",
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
      const raw = Array.isArray(payload.events) ? payload.events : Array.isArray(payload.data) ? payload.data : Array.isArray(payload.results) ? payload.results : Array.isArray(payload.calendar) ? payload.calendar : [];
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
        return [{ id: String(e.id ?? e.event_id ?? `${currency}-${parsedTime}-${index}`), ts: parsedTime, time: iso, currency, impact, title, forecast: String(e.forecast ?? e.consensus ?? ""), previous: String(e.previous ?? ""), actual: String(e.actual ?? ""), status: String(e.status ?? "scheduled") } satisfies CalendarEvent];
      }).sort((a,b) => a.ts-b.ts).slice(0,250);
      if (!events.length) throw new Error("Calendar provider returned no events in a recognised format.");
      return { events, fetchedAt: String(payload.generated_at ?? payload.updated_at ?? new Date().toISOString()), error: null as string | null };
    } catch (e) { return { events: [] as CalendarEvent[], fetchedAt: null, error: e instanceof Error ? e.message : "Economic calendar is temporarily unavailable." }; }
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
        const publishedAt = item.seendate && /^\\d{14}$/.test(item.seendate) ? `${item.seendate.slice(0,4)}-${item.seendate.slice(4,6)}-${item.seendate.slice(6,8)}T${item.seendate.slice(8,10)}:${item.seendate.slice(10,12)}:${item.seendate.slice(12,14)}Z` : null;
        return [{ id: parsed.href, title: item.title.slice(0,320), url: parsed.href, publishedAt, source: (item.domain || parsed.hostname).slice(0,120), country: (item.sourcecountry || "").slice(0,80), image: item.socialimage?.startsWith("https://") ? item.socialimage : null, category: topic, analysis: { explanation: "Review the linked report and confirm the details against another reliable source. A headline alone does not establish the likely direction or size of a market move.", impact: "neutral", confidence: "low", affectedAssets: [], tradingBias: "WAIT", catalysts: ["Verify the full report", "Check live price reaction and liquidity"], riskNote: "Headline-only assessment. No directional edge is established." } }];
      }).sort((a,b) => (b.publishedAt ? Date.parse(b.publishedAt) : 0) - (a.publishedAt ? Date.parse(a.publishedAt) : 0)).slice(0,25);
      if (articles.length) return { articles, source: "GDELT", error: null as string | null };
      throw new Error("GDELT returned no usable headlines");
    } catch (primaryError) {
      try {
        const rss = new URL("https://news.google.com/rss/search");
        rss.searchParams.set("q", topic === "crypto" ? "cryptocurrency bitcoin ethereum markets" : topic === "forex" ? "forex currency central bank markets" : topic === "macro" ? "inflation interest rates central bank economy" : "financial markets forex crypto gold economy");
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
  const [calendar, news] = await Promise.all([calendarPromise, newsPromise.then(articles => ({ articles, error: null as string | null })).catch(e => ({ articles: [] as unknown[], error: e instanceof Error ? e.message : "News provider unavailable" }))]);
  return json({
    articles: news.articles,\n    newsSource: news.source,
    marketSummary: news.error ? "Both public headline feeds are temporarily unavailable. The economic calendar remains available below when its source responds." : `Latest public market headlines are shown below (${news.source}). Automated AI headline analysis is not enabled on this service yet; treat reports as context and verify the full source before drawing a conclusion.`,
    aiAvailable: false, fetchedAt: new Date().toISOString(),
    disclaimer: "News is context only, not a trade instruction. Confirm reports against live market data and technical evidence.",
    feedError: news.error,
    calendar: { events: calendar.events, signals: [], aiAvailable: false, fetchedAt: calendar.fetchedAt, error: calendar.error, timezone: "Africa/Nairobi", signalNote: "No automated directional news bias is available. Wait for actual market reaction and technical confirmation." },
  }, 200, cors);
}
