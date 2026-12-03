# News Intelligence — Appwrite deployment

News Intelligence is part of the Appwrite edition only. The Vite app calls the same-origin Pages Function at `/api/news-intelligence`; it does not call a Supabase function or the Bolt application.

## Access and data flow

1. The Pages Function validates the first-party Appwrite session against the configured Appwrite project.
2. It creates a short-lived Appwrite JWT and checks `/api/membership/status` on the Independent API. Only members whose status is `approved` are allowed to continue.
3. The function retrieves public headlines from GDELT's public DOC API and the economic calendar from ShowMyTrades' public calendar API (no API key). The calendar includes high, medium and low impact events for USD, EUR, GBP, JPY, AUD, NZD, CAD, CHF and CNY, with UTC release time, previous, forecast, actual, status and schedule-change metadata. The browser never receives the Appwrite session cookie at a third-party news provider.
4. The calendar displays event times in Africa/Nairobi (EAT), shows upcoming and recently released events, and refreshes on the same five-minute news refresh cycle. The API window includes the previous six hours plus seven days ahead.
5. When OPENAI_API_KEY is configured, the backend analyzes the latest released events that have both actual and forecast values. It returns BUY / SELL / WAIT fundamental bias, confidence, a short surprise explanation and affected instruments. Events without a published actual or forecast are not given a directional news signal.
4. When the Cloudflare Pages Function secret `OPENAI_API_KEY` is configured, the backend asks the OpenAI Chat Completions API for a cautious, source-limited explanation and directional assessment. The key is never sent to the browser.
5. If the AI secret is absent or the AI provider is unavailable, the feed remains available in clearly labelled headline-only mode. It does not invent a BUY or SELL call; its fallback bias is WAIT.

## Enable AI explanations

In the Cloudflare dashboard, open the **supertechai** Pages project, then **Settings → Variables and Secrets → Production**. Add `OPENAI_API_KEY` as an encrypted secret and redeploy the Appwrite Pages project. Optionally set `OPENAI_NEWS_MODEL` as a plain-text variable; the default is `gpt-4.1-mini`.

Alternatively, from an authenticated Wrangler session, run:

```sh
npx wrangler pages secret put OPENAI_API_KEY --project-name supertechai
```

Do not place the key in source files, Vite environment variables, client-side configuration, or GitHub commits.

## Economic calendar and released-news signals

The calendar source is ShowMyTrades: https://showmytrades.com/tools/economic-calendar. It provides the nine major currency groups and release fields described above. The UI labels its times as Nairobi time. News signals are fundamental bias only, not chart entries; they contain no entry, stop-loss or take-profit. They require an actual and forecast value and should be confirmed against live price action. The provider's schedule confidence and tentative/moved status are shown to avoid treating uncertain times as confirmed.

## News categories

The endpoint supports `all`, `crypto`, `forex`, `macro`, `equities`, and `commodities`. The public feed is limited to the latest 24 hours and 25 validated HTTPS article links per request. The client refreshes on demand and when the category changes.

## Safety

News-derived impact is contextual information, not a platform signal or broker instruction. Headlines can be incomplete, stale, misleading, or followed by a price reaction opposite to the apparent narrative. Members should confirm the full source report, live price action, liquidity, and risk. This feature does not create orders, modify stops, or change any existing trading strategy.
