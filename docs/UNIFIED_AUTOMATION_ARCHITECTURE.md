# SuperTech AI — Unified Mobile Automation Architecture

Status: architecture/audit branch only. No production functions, trading settings, credentials, or live execution were changed.

## Goal

A member should be able to connect a supported broker/exchange from the SuperTech AI mobile app, configure automation, and then close the app. Cloud services continue scanning, routing approved signals, executing orders, protecting positions, reconciling fills, and reporting status. The phone is the control surface, not the trading terminal.

## Repository and deployed-function audit

Supabase project: `jtfsqhewotinvlrcadwq`
Repository: `OgolaMike/SuperTechAi` (default branch `main`)

| Integration | Existing implementation observed | Current gap / next action |
|---|---|---|
| Binance Spot | `binance-spot` v8 connection/settings/status function; scanner contains `binanceSpotAutomation.ts` for limit-intent submission and order reconciliation | Move exchange I/O behind a shared server adapter without changing the current order lifecycle. Confirm scanner scheduling and reconcile behavior before migration. |
| Binance USD-M Futures | `binance-futures` v13; `binance-futures-executor` v6; scanner creates eligible H4-led ten-timeframe intents (minimum six of nine supporting frames, no opposing reads) and invokes executor | Executor signs requests directly from Supabase Edge Functions. Static outbound IP is needed for IP-restricted HMAC keys. Keep current risk, freshness, One-way Mode, duplicate and protective-order checks. |
| OKX USDT swaps | `okx-futures` v5; `okx-futures-executor` v3; scanner creates intents and invokes executor | Separate direct-fetch executor, own encrypted credential fields/settings. Add to shared adapter contract, but preserve OKX-specific contract sizing, position mode and attached-algo protection. Audit recovery for uncertain network outcomes before moving. |
| cTrader | OAuth connect/callback and account discovery; authenticated cloud WebSocket account sync, encrypted OAuth token rotation, broker position reconciliation and read-only mobile sync control | Not a continuously running worker and not an order executor yet. Complete conservative risk sizing, live quote/conversion checks, expected-margin preflight, protected order submission and durable execution-event recovery before demo/live execution. |
| MetaTrader 5 | `mt5-bridge` v5 with worker registration, lease/command queue, idempotency keys, risk preflight and execution attempts; separate `mt5-worker` Python package | The current worker is Windows-only and requires a logged-in MT5 desktop terminal. Its README explicitly says it does **not** yet execute SuperTech signals unattended, manage open positions, trail stops, cancel pending orders or close trades; it only places member-confirmed pending orders. A mobile UI cannot itself host the terminal. Deliver a managed always-on Windows worker and implement the missing unattended lifecycle before claiming full MT5 automation. |
| Deriv | Public WebSocket market-data client and scanner feed | Data-only today. Deriv's current API supports OAuth 2.0 + PKCE and authenticated WebSocket buy/sell/contract monitoring. Add a separate account connection and execution adapter; tokens expire and the documented OAuth flow does not issue refresh tokens, so mobile reauthorization must be supported. Do not mistake public market-data access for account authorization. |

The deployed function inventory also contains `scanner` v29, `push` v11 and related application functions. This plan does not replace the scanner or alter member-facing signal generation.


### Multi-exchange trading rollout (backend-first)

The server-side capability registry is the source of truth for whether an exchange
may be offered for order execution. It deliberately keeps market-data support
separate from trading support:

| Exchange | Spot execution | Derivatives execution |
|---|---|---|
| Binance | Existing path | Existing path |
| OKX | Not implemented | Existing USDT swap path |
| Bybit | Not implemented | Not implemented |
| KuCoin | Not implemented | Not implemented |
| Gate.io | Not implemented | Not implemented |
| MEXC | Not implemented | Not implemented |
| Bitget | Not implemented | Not implemented |
| CoinEx | Not implemented | Not implemented |
| BingX | Not implemented | Not implemented |
| BitMart | Not implemented | Not implemented |

The other eight venues currently have market-data integration only. A venue must
not be marked trading-ready until its backend adapter has completed credential
verification, instrument/precision discovery, account and permission checks,
server-side risk sizing, idempotent order submission, attached protective
stop-loss/take-profit placement, uncertain-outcome recovery, and periodic
position/order reconciliation. Provider-specific order semantics must remain
inside each adapter.

#### Work that belongs in the backend

- Exchange API credentials are submitted only to authenticated backend
  connection endpoints, encrypted at rest, and never returned to the browser.
- Market scanning, candle aggregation, 8-timeframe grading, signal-intent
  creation, account preflight, risk sizing, order submission, SL/TP protection,
  order/position reconciliation, retries, queue processing and health checks
  run in cloud services.
- The mobile app is a control surface for OAuth consent, credential entry,
  account selection, per-account settings, explicit trading authorization,
  emergency stop, notifications and status/history display.
- OAuth consent and provider-side API-key creation cannot be automated away.
  MT5 additionally requires a continuously running Windows terminal/worker;
  cTrader and Deriv require provider-specific authenticated sessions.
- Do not rely on the phone remaining open or connected. A backend worker must
  own all recurring jobs and broker sessions that the provider requires.

The new shared registry and its tests are an inventory/safety gate, not an
executor. It prevents market-data availability from being presented as order
execution readiness. It does not enable any new trading route or change live
execution settings. New venues remain disabled until their adapter and parity
tests are delivered and verified.

## Target topology

1. **Mobile control plane (existing SuperTech AI app):** one Connections screen, provider authorization, account/environment selection, per-account automation toggles, risk limits, emergency stop, status, and order history.
2. **Supabase control plane (retain):** Auth, encrypted credential/token records, account settings, signal intents, risk state, order ledger, execution attempts, audit events, notifications and RLS.
3. **Always-on Linux execution service:** authenticated internal API, durable job consumer, Binance Spot/Futures and OKX adapters, cTrader session manager, Deriv session manager, health/heartbeat and outbound static-IP routing where required.
4. **MT5 host adapter:** a dedicated Windows terminal/worker process using the existing secure MT5 bridge. It registers from the cloud, leases commands, reports heartbeats and returns execution outcomes. It is not replaced by a Linux-only Python wrapper.
5. **Provider adapters:** each provider owns its own signing/authentication, instrument metadata, quantity precision, order types, attached protection, rate limits, retry rules and reconciliation. The orchestration layer uses a common intent contract but does not flatten provider-specific semantics.

## Common execution contract

Each approved intent must carry:
- provider and account/connection ID;
- stable intent ID and deterministic idempotency key;
- symbol/instrument, side, order type and validated price levels;
- strategy/version and signal timestamp/expiry;
- risk snapshot and maximum loss budget;
- explicit demo/live environment and authorization state.

Lifecycle: `created -> validated -> claimed -> submitting -> accepted/partially_filled/filled -> protected -> reconciled`, with terminal `rejected/expired/cancelled` states and an `uncertain` state for timeouts where the broker may have accepted an order. An uncertain submission must be reconciled by client order ID before any retry. Never blindly retry a market order.

## Non-negotiable safety

- No exchange API key/secret or broker password in the mobile client, URLs, logs, analytics, or chat.
- Request minimum scopes/permissions; withdrawal permission remains disabled.
- Encrypt provider credentials at rest; use separate encryption keys by provider or a documented key-version migration.
- Authenticate every internal gateway call with service identity, short-lived signed requests, replay protection and account-level authorization.
- Enforce risk limits server-side immediately before order submission; client toggles are not trusted.
- Preserve emergency stop, daily loss cap, maximum positions, symbol allowlists, fresh-signal checks and protective SL/TP confirmation.
- Fail closed if a protective order is rejected. Reconcile whether an order/position exists before attempting a compensating close.
- Separate demo and live credentials, queues, environment flags and audit records.
- Keep production execution disabled during migration; no connectivity test should place a trade.
- Add health checks for each adapter and alert on stale worker heartbeat, expired token, rejected credentials, unprotected position, or queue backlog.

## Mobile connection flows

- Binance Spot/Futures and OKX: member enters exchange API credentials into a backend-only secure connection flow; verify read/trade scopes, account identity, and withdrawal-disabled status before saving encrypted credentials.
- cTrader: OAuth account consent and discovery; no broker password collection.
- Deriv: OAuth 2.0 Authorization Code + PKCE; request only the trade scope required for execution, store token expiry, and send the user through consent again after expiry because no refresh token is issued.
- MT5: pair the account to a cloud-hosted worker. The member uses mobile to authorize/configure it, while the terminal and worker remain online in the managed host.

## Open-source reuse policy

- Prefer official provider documentation and SDKs for cTrader and Deriv.
- CCXT is MIT-licensed and can be evaluated as a shared crypto REST adapter for supported exchanges. It is not a hosted gateway, does not supply static egress IPs, and does not replace our risk, idempotency, protection, or reconciliation logic. Do not swap existing Binance/OKX order paths to CCXT until parity tests pass.
- Third-party MT5 Docker/Wine repositories are research references only. Their existence does not prove reliable or vendor-supported MT5 execution on a free ARM Linux instance. Review licenses, dependencies, security posture and terminal compatibility before reuse.
- Copy only code with a compatible license, preserve required notices, pin versions/commits, and add SuperTech-specific tests. Do not import an entire bot with its own strategy or risk policy.

## Delivery phases

### Phase 0 — Baseline and safety inventory
- Snapshot existing function versions, schema, secrets names (never values), scanner call graph, and current execution settings.
- Add automated tests around signal freshness, idempotency, risk limits, demo/live separation, and protective-order failure paths.
- Verify every current adapter's order reconciliation and failure semantics.

### Phase 1 — Mobile connection foundation
- Normalize provider account records behind a common connection registry while retaining provider-specific credential tables during migration.
- Add connection capabilities/status fields (connectivity, trading authorization, environment, last heartbeat/check, required reauthorization).
- Make the mobile UI a single provider-agnostic connection dashboard. cTrader and Deriv use OAuth consent; Binance/OKX use exchange API credentials entered only into the secure backend flow; MT5 pairs with the cloud-hosted worker.

### Phase 2 — Shared cloud execution service
- Build a small, always-on Linux service with static outbound IPv4 and private ingress.
- Start with Binance Spot/Futures and OKX adapter wrappers around existing tested behavior; add idempotent job consumption and broker reconciliation.
- Route cTrader and Deriv persistent WebSocket sessions through provider-specific session managers.
- Keep Supabase Edge Functions as authenticated control-plane endpoints and compatibility shims until each adapter passes parity tests.

### Phase 3 — MT5 mobile-first hosting
- Package the existing Windows worker for managed installation on a continuously running Windows host.
- The member pairs an account from mobile; the worker's host stays online independently of the member's phone.
- Do not promise a zero-cost, all-platform MT5 host until Windows terminal hosting and broker compatibility are demonstrated. An Oracle Always Free ARM Linux VM is not a drop-in replacement for a Windows MT5 terminal.

### Phase 4 — Safe cutover
- Shadow mode first: compare decisions and preflight outputs without submitting orders.
- Demo execution next, provider by provider.
- Reconcile broker state against SuperTech records; run duplicate and outage tests.
- Enable live execution only after explicit member authorization, operational sign-off and rollback plan.

## Hosting decision

A single Linux cloud host can support the crypto adapters and persistent cTrader/Deriv sessions. A static egress IP solves Binance's IP allowlist constraint only for traffic that actually exits through that host. It does not solve MT5's Windows terminal dependency.

Oracle Cloud Always Free can be evaluated for the Linux component, but free capacity, account eligibility, IPv4 charges and resource reclamation must be verified before promising zero monthly cost. A truly free and dependable Windows MT5 host is not established. The product can still be mobile-first; the execution infrastructure simply remains online in the cloud.

## Current branch implementation (not deployed)

The development branch now contains:
- A mobile Connections control centre that opens the existing Binance, OKX, cTrader and MT5 management screens.
- A read-only `automation-status` Edge Function. It validates the signed-in member, scopes every settings/worker query to that member's `user_id`, selects only non-secret health fields, masks the MT5 account login to its last four characters, and sends `Cache-Control: no-store`.
- Status classification that distinguishes connected, connecting, attention-required and not-connected states. MT5 is only shown connected when a member's worker reports a recent heartbeat.
- Unit tests for status classification, heartbeat freshness and account-login masking, alongside the shared execution-contract tests.

The browser does not query private OKX settings or the MT5 worker table directly. The service endpoint does not return credentials, token references, worker-token hashes, or order data. It is still a status view, not a broker connectivity preflight or permission to trade.

The provider-neutral execution contract is now enforced in the existing Binance USD-M Futures and OKX Futures Edge Function executors immediately before their provider-specific order setup/submission. Both adapters retain their own exchange sizing, position-mode checks, risk checks, attached/conditional protection and order reconciliation. The contract adds a common final validation for provider/account identity, signal expiry, side/order shape, size, protection geometry, risk ceilings, environment, live authorization and emergency stop. No new executor has replaced either adapter, and this is not yet an always-on external gateway.

This work exists on the development branch and remains behind PR review/CI. It does not deploy an Edge Function, alter production database schema or secrets, rotate credentials, change live flags, invoke an executor, or submit a broker order. Binance Spot still needs its own contract integration and provider parity tests; full execution gateway hosting and static egress remain separate work.


### cTrader cloud progress (branch only)
- `ctrader-cloud-reconcile` authenticates the member, rotates encrypted OAuth tokens with optimistic concurrency, authenticates the cTrader app/account over JSON WebSocket, and reads broker positions/pending orders. It is read-only and does not submit, amend or close orders.
- `_shared/ctrader-risk-sizing.ts` adds a pure, unit-tested sizing calculation for linear instruments only when the symbol quote currency equals the account deposit currency. It uses cTrader's moneyDigits scale and volume-in-cents convention, rounds down to the broker's volume step, and rejects minimum volumes that would exceed the risk budget.
- `_shared/ctrader-order-payload.ts` builds validated, protected LIMIT/STOP request payloads using cTrader order/side enums and a deterministic intent label. It rejects MARKET orders until the separate immediate-protection/flatten path is verified. For limited-risk accounts it emits relative stop/target distances with the guaranteed-stop flag only when the symbol supports GSL; otherwise it fails closed.
- This sizing helper is not yet wired into a broker order path. Cross-currency conversion, non-linear contract types, live spread validation, expected-margin limits, and durable execution reconciliation remain mandatory before any order submission.
- The cTrader Open API documents order volume in hundredths of a unit and exposes broker-specific min/max/step volume rules, trading mode and stop-distance constraints. The executor must use the account's actual symbol metadata, not generic lot assumptions.


### cTrader broker preflight controls (branch only)
- Added a fail-closed, pure preflight validator for account access rights, symbol trading mode, short-selling permission, limited-risk guaranteed-stop requirements, live bid/ask spread, and broker min/max/step volume rules.
- These checks are unit-tested and do not submit, amend or close orders.
- The preflight validator is not yet connected to a persistent cloud executor. The next implementation stage must obtain fresh account/symbol/quote metadata from cTrader, calculate the risk size using the verified instrument model, request broker expected margin, and only then build the durable protected-order adapter.


### cTrader live broker preflight preview (branch only)
- The authenticated, read-only reconciliation function can now return the broker's available symbol catalogue for the mobile interface.
- An optional preflight preview fetches the selected full symbol specification by broker symbol ID, including trading mode, short-selling/GSL capability, pip position and volume min/max/step.
- It subscribes to the selected symbol's live spot feed with timestamps, waits for both the subscription response and a matching bid/ask event, rejects stale/untimestamped quotes, and converts cTrader's 1/100000 price representation to the symbol's precision.
- Risk sizing is restricted to broker categories identified as Forex/Currency and non-spread-betting accounts. Unsupported instrument/account models fail closed; limited-risk accounts using GSL-based margin calculation strategies are also blocked because the standard expected-margin request does not model that calculation.
- It resolves quote/deposit asset names from the broker asset list, then calculates a conservative risk size only when quote and deposit currencies match. Other currency pairs fail closed.
- It runs the existing account/symbol/spread/volume preflight and requests cTrader's broker-calculated expected margin for the exact computed volume and trade side.
- The mobile cTrader screen now exposes a read-only preview with broker quote, spread, calculated size, risk-at-stop, expected margin and margin-to-balance estimate.
- **Important limitation:** the cTrader expected-margin response does not itself provide free margin. The preview therefore reports `freeMarginVerified: false` and cannot authorize execution. Account equity/free-margin calculation, contract-model validation, durable execution, protected order submission and broker reconciliation remain outstanding.
- This workflow is read-only: it does not submit, amend or cancel orders. No production function was deployed.


### cTrader account equity and free-margin verification (branch only)
- The live and demo account environment routing remains explicit: the reconciliation endpoint connects to cTrader's live WebSocket host for accounts stored with `environment=live`, and the demo host only for `environment=demo`. The new margin snapshot does not force demo mode.
- The read-only preview now requests the broker's open-position snapshot and account-wide unrealized PnL (Open API request/response 2187/2188), then calculates equity as balance plus broker-reported net unrealized PnL.
- Existing used margin is summed from every open position using each position's own `moneyDigits` scale. PnL uses the response's `moneyDigits`; balance uses the trader's `moneyDigits`. Missing precision, missing/extra PnL rows, duplicate positions, or incomplete margin data fail closed.
- A second trader-info read must return the same broker `balanceVersion` as the first read; otherwise the preview rejects the snapshot as changed during calculation.
- New-order expected margin is compared with reconstructed free margin, with a hard 50% maximum expected-margin/equity ratio and a 25% free-margin safety buffer. These are conservative preview guards, not user-overridable execution permissions.
- The result is still read-only and explicitly reports `executionAuthorized=false`. This is designed to validate the actual live account connection and broker data without placing a trade. A persistent protected-order executor, immediate SL/TP verification, and durable uncertain-submit recovery are still required before execution can be enabled.
