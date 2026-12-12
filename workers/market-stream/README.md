# SuperTech AI Real-Time Market Stream (Appwrite edition)

This is an additive, standalone Cloudflare Worker + Durable Object service. It does
not replace the Appwrite API, change the React application, write to Appwrite, or
touch the Bolt/Supabase edition. It carries public market quotes only; it is not an
order-execution channel.

## Data path

`MT5 OnTick EA -> local TCP relay (127.0.0.1) -> authenticated WSS ingest -> Durable
Object fan-out -> existing app's opt-in WebSocket adapter`

- `GET /health`: service health.
- `WSS /ws/ingest`: authenticated publisher; requires
  `Authorization: Bearer <STREAM_INGEST_TOKEN>`.
- `WSS /ws/market`: read-only market-data subscribers.
- Tick payloads are validated and broadcast in memory. No tick history or account
  details are persisted.

## Deploy separately

From the repository root:

```sh
npx wrangler secret put STREAM_INGEST_TOKEN --config workers/market-stream/wrangler.toml
npx wrangler deploy --config workers/market-stream/wrangler.toml
```

Use a long random token and keep it only in the private MT5 machine's environment
and Cloudflare secret store. Never commit it or put it in a browser bundle.

## Native MT5 event-driven publisher (preferred)

The preferred publisher uses the MT5 Expert Advisor's native `OnTick` event.
It sends each changed broker quote over a local TCP connection to a Python relay.
Only the relay holds the private Cloudflare ingest token; the EA never receives
that credential and cannot place, modify, or close trades.

On the private Windows PC/VPS already running the logged-in MT5 terminal:

```powershell
pip install -r .\\mt5-worker\\market-stream\\requirements.txt
$env:STAI_MARKET_STREAM_URL = "wss://YOUR-STREAM-WORKER.workers.dev"
$env:STAI_MARKET_STREAM_TOKEN = "YOUR_PRIVATE_INGEST_TOKEN"
python .\mt5-worker\market-stream\stream_relay.py
```

In MT5, add `127.0.0.1` to the terminal's permitted socket addresses under
Tools -> Options -> Expert Advisors. Compile
`mt5-worker/market-stream/SuperTechAI_TickPublisher.mq5` in MetaEditor, attach
the EA to each symbol chart you want to stream, and keep the terminal connected.
The relay listens only on loopback port 8765 by default. The ingest token stays
in the relay process environment and Cloudflare secret store, never in the EA,
chart inputs, browser bundle, or source control.

The EA is read-only and separate from the existing `worker.py` execution bridge.
It publishes quotes only and has no order-submission functions.

### Optional Python polling fallback

If installing an EA is not possible, the earlier `stream_ticks.py` publisher
can sample the MT5 Python terminal API and forward quotes. It is a fallback, not
the preferred low-latency path, because it polls rather than using native
`OnTick` events.

## Latency and operational limits

The preferred EA publishes from the terminal's native `OnTick` event, avoiding
Python polling of the MT5 API. The local TCP hop is loopback-only; the relay then
uses a persistent authenticated WebSocket. This removes the 20–250 ms polling
ceiling, but it does not remove broker feed latency, terminal scheduling, local
relay scheduling, network transit, Cloudflare routing, or browser rendering.
Exact parity with MT5's internal display is not guaranteed and must be measured
on the same broker, symbol, and VPS/network path.

Browser viewers are restricted to the Appwrite production origin in `ALLOWED_ORIGINS`. Add any explicitly approved preview origin there only for controlled testing. The Durable Object provides live fan-out only. Disconnected viewers do not receive
missed ticks; they must resubscribe and obtain a fresh quote/candle snapshot from
the existing historical-data source. Do not use this stream alone for candle
reconstruction, signal decisions, or automation until sequence/recovery and
source-quality checks are implemented and validated.

## Rollout safety

1. Deploy this service independently; do not change the production app.
2. Run the native MT5 EA and local relay against a demo terminal first.
3. Subscribe a test client to `/ws/market` and compare timestamps with MT5.
4. Measure source-to-gateway and gateway-to-browser latency over a representative
   session, including reconnects.
5. Only then add the app adapter behind an explicit feature flag. Existing REST/
   polling data remains the fallback until separately approved.

No live order actions are exposed by this service.
