# SuperTech AI Real-Time Market Stream (Appwrite edition)

This is an additive, standalone Cloudflare Worker + Durable Object service. It does
not replace the Appwrite API, change the React application, write to Appwrite, or
touch the Bolt/Supabase edition. It carries public market quotes only; it is not an
order-execution channel.

## Data path

`MT5 terminal -> read-only Python sidecar -> authenticated WSS ingest -> Durable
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

## MT5 publisher

Install the additional dependency on the private Windows PC/VPS already running
the member's logged-in MT5 terminal:

```powershell
pip install websocket-client
$env:STAI_MARKET_STREAM_URL = "wss://YOUR-STREAM-WORKER.workers.dev"
$env:STAI_MARKET_STREAM_TOKEN = "YOUR_PRIVATE_INGEST_TOKEN"
$env:STAI_STREAM_SYMBOLS = "EURUSD,GBPUSD"
$env:STAI_STREAM_SAMPLE_SECONDS = "0.05"
python .\stream_ticks.py
```

The sidecar is read-only and separate from `worker.py`; it does not change the
existing bridge, credentials, or trading permissions. Exact symbol names must
match the broker terminal (including suffixes).

## Latency and operational limits

The sidecar samples the MT5 Python terminal API at a configurable 20–250 ms
interval (50 ms by default), then forwards changed quote timestamps over a
persistent WebSocket. This is not a native MQL5 `OnTick` callback, so it cannot
claim to match MT5's internal tick delivery exactly. Broker terminal delivery,
Windows scheduling, network path, Cloudflare routing, and the browser all add
latency. Benchmark the same symbol against MT5 before enabling it as a primary
feed. A native MQL5 event-driven publisher can be a later optimization if the
benchmark shows the Python polling ceiling is insufficient.

The Durable Object provides live fan-out only. Disconnected viewers do not receive
missed ticks; they must resubscribe and obtain a fresh quote/candle snapshot from
the existing historical-data source. Do not use this stream alone for candle
reconstruction, signal decisions, or automation until sequence/recovery and
source-quality checks are implemented and validated.

## Rollout safety

1. Deploy this service independently; do not change the production app.
2. Run the MT5 sidecar against a demo terminal first.
3. Subscribe a test client to `/ws/market` and compare timestamps with MT5.
4. Measure source-to-gateway and gateway-to-browser latency over a representative
   session, including reconnects.
5. Only then add the app adapter behind an explicit feature flag. Existing REST/
   polling data remains the fallback until separately approved.

No live order actions are exposed by this service.
