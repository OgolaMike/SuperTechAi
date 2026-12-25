const ALLOWED_HOSTS = new Set([
  "www.okx.com", "api.bybit.com", "api.kucoin.com", "api.gateio.ws",
  "api.bitget.com", "api.mexc.com", "api.coinex.com", "open-api.bingx.com",
  "api-cloud.bitmart.com", "api.binance.com", "api-gcp.binance.com", "api1.binance.com",
  "api2.binance.com", "api3.binance.com", "api4.binance.com", "data-api.binance.vision",
]);

const json = (body: unknown, status: number, extraHeaders: Record<string, string> = {}) => new Response(JSON.stringify(body), {
  status,
  headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "x-supertech-market-proxy": "pages-function",
    ...extraHeaders,
  },
});

export const onRequestGet: PagesFunction = async ({ request }) => {
  const requestUrl = new URL(request.url);
  const origin = request.headers.get("origin");
  if (origin && origin !== requestUrl.origin) return json({ error: "origin_not_allowed" }, 403);

  const raw = requestUrl.searchParams.get("url");
  if (!raw) return json({ error: "missing_url" }, 400);

  let target: URL;
  try {
    target = new URL(raw);
  } catch {
    return json({ error: "invalid_url" }, 400);
  }

  if (
    target.protocol !== "https:" ||
    !ALLOWED_HOSTS.has(target.hostname) ||
    target.username ||
    target.password ||
    target.port ||
    target.hash
  ) return json({ error: "upstream_not_allowed" }, 403);

  const controller = new AbortController();
  // exchangeInfo and the full 24-hour ticker can be slow from some Cloudflare
  // regions. Keep a bounded request, but allow enough time for these large public
  // catalogue responses before the client tries the next official Binance host.
  const timeout = setTimeout(() => controller.abort(), 20_000);
  try {
    const upstream = await fetch(target.toString(), {
      method: "GET",
      headers: { accept: "application/json" },
      signal: controller.signal,
      cf: { cacheTtl: 15, cacheEverything: true },
    });
    const body = await upstream.text();
    const contentType = upstream.headers.get("content-type") || "";

    if (!upstream.ok) {
      return json({
        error: upstream.status === 429 ? "upstream_rate_limited" : "upstream_http_error",
        upstreamStatus: upstream.status,
        upstreamHost: target.hostname,
      }, upstream.status, { "x-market-upstream-status": String(upstream.status) });
    }

    if (!contentType.toLowerCase().includes("json")) {
      return json({ error: "upstream_non_json_response", upstreamHost: target.hostname }, 502);
    }

    try {
      JSON.parse(body);
    } catch {
      return json({ error: "upstream_invalid_json", upstreamHost: target.hostname }, 502);
    }

    return new Response(body, {
      status: 200,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "public, max-age=0, s-maxage=15",
        "x-content-type-options": "nosniff",
        "x-supertech-market-proxy": "pages-function",
        "x-market-upstream-status": "200",
        "x-market-upstream-host": target.hostname,
      },
    });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "AbortError";
    return json({
      error: timedOut ? "upstream_timeout" : "upstream_unavailable",
      upstreamHost: target.hostname,
    }, 502);
  } finally {
    clearTimeout(timeout);
  }
};
