type NewsEnv = { APPWRITE_ENDPOINT: string; APPWRITE_PROJECT_ID: string; };
type CalendarEvent = { id: string; ts: number; time: string; currency: string; impact: string; title: string; forecast: string; previous: string; actual: string; status: string; };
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
      const payload = await response.json() as { events?: CalendarEvent[]; generated_at?: string };
      const events = (Array.isArray(payload.events) ? payload.events : []).filter(e => typeof e.id === "string" && typeof e.ts === "number" && typeof e.title === "string" && typeof e.currency === "string").sort((a,b) => a.ts-b.ts).slice(0,250);
      return { events, fetchedAt: payload.generated_at || new Date().toISOString(), error: null as string | null };
    } catch (e) { return { events: [] as CalendarEvent[], fetchedAt: null, error: e instanceof Error ? e.message : "Economic calendar is temporarily unavailable." }; }
  })();
  const newsPromise = (async () => {
    const target = new URL("https://api.gdeltproject.org/api/v2/doc/doc");
    target.searchParams.set("query", topics[topic] || topics.all); target.searchParams.set("mode", "ArtList"); target.searchParams.set("format", "json"); target.searchParams.set("maxrecords", "30"); target.searchParams.set("sort", "HybridRel"); target.searchParams.set("timespan", "24h");
    const response = await fetch(target, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(9000) });
    if (!response.ok) throw new Error(`News provider returned ${response.status}`);
    const payload = await response.json() as { articles?: Array<{ url?: string; title?: string; seendate?: string; domain?: string; sourcecountry?: string; socialimage?: string }> };
    const seen = new Set<string>();
    return (Array.isArray(payload.articles) ? payload.articles : []).flatMap(item => {
      if (!item.title || !item.url) return [];
      let parsed: URL; try { parsed = new URL(item.url); } catch { return []; }
      if (parsed.protocol !== "https:" || seen.has(parsed.href)) return [];
      seen.add(parsed.href);
      const publishedAt = item.seendate && /^\d{14}$/.test(item.seendate) ? `${item.seendate.slice(0,4)}-${item.seendate.slice(4,6)}-${item.seendate.slice(6,8)}T${item.seendate.slice(8,10)}:${item.seendate.slice(10,12)}:${item.seendate.slice(12,14)}Z` : null;
      return [{ id: parsed.href, title: item.title.slice(0,320), url: parsed.href, publishedAt, source: (item.domain || parsed.hostname).slice(0,120), country: (item.sourcecountry || "").slice(0,80), image: item.socialimage?.startsWith("https://") ? item.socialimage : null, category: topic, analysis: { explanation: "Review the linked report and confirm the details against another reliable source. A headline alone does not establish the likely direction or size of a market move.", impact: "neutral", confidence: "low", affectedAssets: [], tradingBias: "WAIT", catalysts: ["Verify the full report", "Check live price reaction and liquidity"], riskNote: "Headline-only assessment. No directional edge is established." } }];
    }).sort((a,b) => (b.publishedAt ? Date.parse(b.publishedAt) : 0) - (a.publishedAt ? Date.parse(a.publishedAt) : 0)).slice(0,25);
  })();
  const [calendar, news] = await Promise.all([calendarPromise, newsPromise.then(articles => ({ articles, error: null as string | null })).catch(e => ({ articles: [] as unknown[], error: e instanceof Error ? e.message : "News provider unavailable" }))]);
  return json({
    articles: news.articles,
    marketSummary: news.error ? "The public news feed is temporarily unavailable. The economic calendar remains available below when its source responds." : "Latest public market headlines are shown below. Automated AI headline analysis is not enabled on this service yet; treat reports as context and verify the full source before drawing a conclusion.",
    aiAvailable: false, fetchedAt: new Date().toISOString(),
    disclaimer: "News is context only, not a trade instruction. Confirm reports against live market data and technical evidence.",
    feedError: news.error,
    calendar: { events: calendar.events, signals: [], aiAvailable: false, fetchedAt: calendar.fetchedAt, error: calendar.error, timezone: "Africa/Nairobi", signalNote: "No automated directional news bias is available. Wait for actual market reaction and technical confirmation." },
  }, 200, cors);
}
