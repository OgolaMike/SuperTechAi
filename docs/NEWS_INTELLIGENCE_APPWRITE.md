# News Intelligence — Appwrite deployment

News Intelligence belongs to the Appwrite edition only. The browser calls the same-origin Cloudflare Pages Function at `/api/news-intelligence`. Pages forwards the short-lived Appwrite JWT to the independent API Worker; the browser never calls a third-party news provider directly, and the long-lived Appwrite session cookie is not forwarded.

## Request and access flow

1. The signed-in client requests a short-lived Appwrite JWT from `/account/jwts`.
2. The browser calls `https://main.supertechai.pages.dev/api/news-intelligence?topic=all` (same-origin relative URL).
3. The Pages Function forwards only the Authorization bearer JWT to `https://supertechai-independent-api.mikedavid45.workers.dev/api/news-intelligence`.
4. The Worker validates the JWT with the configured Appwrite project, then checks `/api/membership/status`. Only approved members and configured admins can access the feed.
5. The Worker loads the economic calendar and market headlines concurrently. Headline retrieval tries GDELT first and Google News RSS as a backup. Calendar retrieval uses the ShowMyTrades public economic calendar API, with an official BLS Employment Situation/NFP schedule fallback when that source is unavailable or omits the NFP event.
6. The client shows event times in Africa/Nairobi (EAT), separates upcoming events from released events, and refreshes the feed periodically and on demand.

## Data sources

- **Economic calendar:** [ShowMyTrades Economic Calendar](https://showmytrades.com/tools/economic-calendar) and its documented no-key JSON endpoint: `https://showmytrades.com/api/public/calendar/v1`. It covers USD, EUR, GBP, JPY, AUD, NZD, CAD, CHF and CNY, with UTC timestamps, impact, previous, forecast, actual, schedule status and confidence metadata. The API caches calendar responses for 15 minutes; the app should not poll it more frequently than needed.
- **NFP schedule fallback:** the official U.S. Bureau of Labor Statistics Employment Situation schedule. Scheduled forecast, previous and actual values remain blank until published; the app must never invent them.
- **Headlines:** GDELT DOC API, with Google News RSS as a fallback. Headlines are limited to recent results and validated HTTPS article links.

## Enable AI explanations (important)

The AI analysis runs inside **the independent Cloudflare Worker**, not inside the Pages Function. Adding `OPENAI_API_KEY` to the Pages project's secrets does not configure the Worker.

Set the key as an encrypted secret on the Worker using an authenticated Wrangler session:

```sh
npx wrangler secret put OPENAI_API_KEY --config workers/independent-api/wrangler.toml
```

The Worker already sets `OPENAI_NEWS_MODEL` to `gpt-4.1-mini` in `workers/independent-api/wrangler.toml`. You can change that plain-text model setting there if required. To verify configuration without exposing the key value:

```sh
npx wrangler secret list --config workers/independent-api/wrangler.toml
```

Then deploy the independent Worker using the repository's `Deploy SuperTech AI independent API` workflow. Never place the key in source files, Vite variables, browser code, or GitHub commits.

If the AI secret is absent or OpenAI is unavailable, headlines and calendar data should still load in clearly labelled headline-only mode. The fallback must remain neutral/WAIT and must not fabricate a directional call.

## News categories and safety

The endpoint supports `all`, `crypto`, `forex`, `macro`, `equities`, and `commodities`. Calendar signals are fundamental context only, not chart entries. A BUY/SELL label is never an order instruction and must be based only on a released event with both actual and forecast values. Events without verified values remain informational.

News can be incomplete, stale, misleading, or followed by a price reaction opposite to the apparent narrative. Members should confirm the original source, live price action, liquidity and risk. News Intelligence does not create orders, modify stops, or change any existing trading strategy.
