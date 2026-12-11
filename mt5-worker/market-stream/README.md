# SuperTech AI MT5 OnTick Publisher

This optional Expert Advisor is a **read-only market-data publisher**. It forwards each new quote delivered to MT5's native `OnTick()` callback to the independent SuperTech AI market-stream Worker. It does not place, modify, or close trades.

## Why this is different

The existing Python `stream_ticks.py` sidecar samples MT5 using a configurable polling interval (50 ms by default). This EA is invoked by MT5 when a new tick arrives, so it removes that deliberate polling interval at the source.

The EA uses MT5 `WebRequest()` over HTTPS for each tick. That is event-driven but is not a persistent WebSocket connection; HTTP request and network overhead still apply. Benchmark it against the polling sidecar and MT5 itself before choosing a production transport.

## Setup

1. Deploy the separate `workers/market-stream` Worker using its own Wrangler configuration.
2. Configure the `STREAM_INGEST_TOKEN` Worker secret with a long random ingest-only token. Keep the token private and rotate it if exposed.
3. Compile `SuperTechAI_OnTick_Publisher.mq5` in MetaEditor and attach it to the chart for the exact broker symbol to test.
4. In MT5, open **Tools → Options → Expert Advisors**, enable WebRequest for listed URLs, and add the Worker origin (for example, `https://your-worker.example.workers.dev`).
5. In the EA inputs, set `IngestURL` to the Worker's `/tick` endpoint and `IngestToken` to the ingest-only token.
6. Keep the EA attached and the terminal connected. The EA publishes only the chart symbol; attach one instance per symbol you want to measure.

## Safety and limitations

- Read-only: there are no trading functions in the EA.
- The token authorizes market-data ingestion only; it must not be reused for Appwrite, account access, or trading.
- The token is an EA input and may be visible to someone with access to terminal configuration. Use a dedicated revocable token and a private terminal.
- MT5 blocks WebRequest in Strategy Tester; validate on a connected demo terminal.
- WebRequest is synchronous and can briefly delay the EA's tick handler while the HTTP request completes. The timeout defaults to 1.2 seconds; use a low timeout and monitor failures. Do not run this EA on a terminal responsible for time-critical trade execution.
- The Worker broadcasts to connected viewers in memory only. It does not store quotes or change SuperTech AI signal calculations.
- Browser integration is not enabled by this PR. This is an isolated publisher/gateway prototype until a separate viewer client and latency benchmark are approved.
- Do not merge or deploy this prototype based only on passing unit tests. Verify real MT5 tick delivery, reconnect behavior, stale-feed detection, and tick-to-browser latency first.
