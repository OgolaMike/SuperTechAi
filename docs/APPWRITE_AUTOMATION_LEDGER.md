# Appwrite Automation Ledger and Performance Index

This document describes the Appwrite edition only.

## Eligibility contract

- Automation opportunity tracking starts at **M15** (900 seconds) and higher.
- A valid directional TP2 is mandatory: BUY requires stop-loss below entry and TP2 above entry; SELL requires stop-loss above entry and TP2 below entry.
- The signal must be fresh. The Worker rejects stale candidates.
- Each market/timeframe signal is tracked once using a deterministic member-scoped key. Repeated updates are idempotent.
- Bollinger opportunity grade, score and band-width percentage are stored beside the candidate when available.
- Simple Signals, Super Signals, manual trades and general signal-history records are not automated orders and never enter the performance-index sample.

## Lifecycle truth

The member-facing ledger endpoint can record **eligible opportunities only**. It initializes each row with:

- `eligibility_status = eligible`
- `execution_status = not_attempted`
- `execution_attempts = 0`
- `outcome_status = unresolved`
- `index_eligible = false`

The endpoint does not accept broker fills, execution attempts, protection confirmations, P&L or closed outcomes from the browser. Those fields must be written by a future authenticated server-side execution/reconciliation service after it has independently verified broker responses.

An account connection is not execution readiness. Current Appwrite Worker capability responses continue to report `executionEnabled: false`; no order placement is introduced by this ledger.

## Durable data model

- `automation_opportunities`: one idempotent row per member, signal key, market and timeframe. Stores eligibility, signal levels, Bollinger grade, future broker/execution fields and net financial outcome fields.
- `automation_order_events`: append-only lifecycle events. The initial member-facing event is `eligible_opportunity_recorded`. Future executor-only event types should include attempt, accepted/rejected, fill, protection-confirmed, partial-fill, cancel, close, reconciliation and recovery.

Both tables must have row security enabled and no table-level client permissions. The provisioning script is additive/idempotent and stops on column type drift or unsafe permissions.

## Automated-only performance index

Only rows with both `index_eligible = true` and `execution_status = broker_confirmed` can contribute to automated performance. A row must also be closed with a finite `net_pnl` to contribute to closed-order outcome metrics. Net P&L must already include fees and funding.

The score is withheld until at least 20 verified closed automated orders exist. Once eligible, the transparent 0–100 score is:

| Component | Weight | Definition |
|---|---:|---|
| Execution success | 20% | Broker-confirmed orders divided by total execution attempts |
| Protection reliability | 25% | Broker-confirmed protected orders divided by broker-confirmed orders |
| Profitable closes | 20% | Closed orders with positive net P&L divided by all verified closed orders |
| TP2 achievement | 20% | Closed orders reaching TP2 divided by all verified closed orders |
| Profit factor | 15% | Positive net P&L divided by absolute negative net P&L, scaled to 100 at 2.0 or above |

Every component is shown beside the score. Open, unresolved, rejected-but-unfilled, manual and signal-only records do not count as closed-order outcomes. An absent sample is shown as unavailable, never as a made-up zero.

## Bollinger learning

The current Bollinger grade is recorded with an eligible opportunity when history is sufficient. Once an execution and reconciliation service exists, performance reporting segments verified outcomes by grade (A+, A, B, C, D), market, timeframe and direction. Compare win rate, TP2 rate, net P&L and sample size; small grade samples remain descriptive only. Do not treat a higher volatility grade as a higher probability of winning.

## Deployment

The Appwrite Pages release workflow provisions the two private tables with the existing server-side Appwrite schema key and deploys the independent Appwrite Worker. Set these Worker variables after provisioning:

- `AUTOMATION_OPPORTUNITIES_TABLE_ID=automation_opportunities`
- `AUTOMATION_ORDER_EVENTS_TABLE_ID=automation_order_events`

No Supabase tables, functions or credentials are used.
