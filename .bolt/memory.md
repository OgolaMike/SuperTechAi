# Project memory

## Product intent & audience

- **SuperTech Ai** — premium AI-driven trading and business ecosystem (Vite + React + Tailwind, Supabase backend).
- Core audience: members receiving trading signals, referrals/commissions, academy learning; admins managing membership, payments, commissions.
- Long-term goal: functional parity with a separate Appwrite edition (`main.supertechai.pages.dev`); Bolt edition is Supabase-backed at `deriv-sma-signal-das-04us.bolt.host`. The two apps must stay independent — no shared backends, never touch the Appwrite production app.
- Full-featured, production-worthy platform: trading intelligence (16 timeframes, MA20 crossover strategies, unified signal engine), news calendar, AI analysis, AI Companion (connected to real market intelligence, not a static chatbot), Academy (modules, video lessons, progression tracking), membership/business module, company administration, notifications.

## Brand personality & voice

- Official identity: **SuperTech Ai** — preserve exact branding; premium, "part of the AI revolution."
- Signal explanations use plain-language reasons (trend direction, timeframe agreement, momentum reading, risk-to-reward) — members see confidence at a glance.

## Visual design & UX direction

- Dashboard-style member app; signals presented with momentum + strength meters, reason rows animating in with subtle staggered fade-in.
- Signal alert popup plus Super Signal history panel both surface the same reasons.
- Premium presentation expected for Academy and other modules; mobile responsiveness is a priority.
- Notification click must navigate to its corresponding page/item; optional background notification sound.

## Decisions, constraints & rationale

- **Unified signal engine**: one conclusion per asset (one trend, one stop-loss, three targets), led by H4; per-timeframe math runs as hidden supporting confirmation. Deployed in the backend scanner.
- **Momentum filter**: weak crossovers rejected — momentum measured over last 5 H4 closes vs recent history before publishing.
- **ML strength scoring**: model trained on completed past signals; timeframe agreement + momentum + risk-to-reward → 0–100 score persisted per signal.
- Super Signal history table (live Supabase DB) stores momentum, strength, reasons, grade, confirmation for outcome tracking.
- All admin/member actions must actually mutate the DB and reflect immediately; no fake success toasts or disconnected buttons.
- Authorization enforced: ordinary members blocked from company admin functions.
- All 16 timeframes must be selectable and drive the unified engine; trading rules and commission structure are fixed — do not silently alter.
- Supabase owns auth, profiles, membership, referrals, commissions, signals, notifications, news, market data, edge functions, scheduled tasks; RLS on all tables.
- Never hardcode secrets; env-var-documented API providers with graceful multi-provider fallbacks; never claim an untested integration works.
- Build + type check + automated tests run before completion; mobile responsiveness tested; data persistence verified across refresh.

## Open questions & assumptions

- Appwrite source-code access / Supabase config was requested for true parity — confirm availability; otherwise identify per-feature blockers explicitly in the completion report.
- Backend scanner deployment pipeline (config entries added for the unified engine function) — verify it deploys on future engine changes.
- ML scoring model retraining cadence and how outcome tracking feeds back into it is not yet specified.
- Notification sound support across target browsers/platforms may be partial — confirm acceptable fallback behavior.