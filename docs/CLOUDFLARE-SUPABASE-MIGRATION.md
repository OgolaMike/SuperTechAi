# Cloudflare migration — Supabase edition only

## Scope boundary

This repository is the Supabase-backed SuperTech AI edition. This migration workflow is intentionally scoped to the Cloudflare Pages project `supertechai-supabase`.

**Do not connect, deploy, or configure the Appwrite edition from this repository or workflow.** The Appwrite production deployment at `https://main.supertechai.pages.dev/` must remain independent and untouched.

## What this migration changes

- Moves only the frontend hosting target for this Supabase edition to Cloudflare Pages.
- Keeps the existing Supabase project, database, Auth, email verification, password recovery, Edge Functions, and storage as they are.
- Does not migrate data or change trading logic, signal calculations, exchange connections, secrets, or backend functions.
- Leaves the current Bolt deployment available as a rollback until Cloudflare production is verified.

## Cloudflare project setup

Create a **new** Pages project named `supertechai-supabase`. Do not reuse the Appwrite project's `main` project or its Pages deployment.

Build settings:
- Framework preset: Vite
- Build command: `npm run build`
- Build output directory: `dist`
- Production branch: `main`
- Node.js: 20

The GitHub Actions workflow in `.github/workflows/cloudflare-pages-supabase.yml` performs type-check, lint, build, and deploy. It only deploys this repository's `main` branch to the dedicated `supertechai-supabase` Pages project.

## Required GitHub Actions secrets

Create these secrets in the GitHub repository (and make them available to the `cloudflare-supabase-production` environment):

- `CLOUDFLARE_API_TOKEN` — scoped to the correct Cloudflare account with Cloudflare Pages edit/deploy permission.
- `CLOUDFLARE_ACCOUNT_ID` — the Cloudflare account ID.
- `VITE_SUPABASE_URL` — the existing Supabase project URL.
- `VITE_SUPABASE_ANON_KEY` — the existing Supabase anon/publishable key.

Never put service-role keys, exchange API secrets, private signing keys, or database passwords in Vite variables. Vite variables are bundled into browser code.

## Cutover gate

Do not change DNS, member links, Bolt hosting, Supabase Auth redirect URLs, or production settings until all of the following have been verified on the Cloudflare preview/production deployment:

1. Registration, sign-in, email verification, sign-out, and password recovery.
2. Existing member records and referral/account data load from the same Supabase project.
3. Dashboard, charts, live data, signal history, Entry/TP/SL, and strategy views.
4. Push notifications and service-worker/PWA installation.
5. Supabase Edge Function calls and all existing automation connection screens.
6. Browser console/network checks show no missing assets, CORS, auth redirect, or API errors.

Only after these checks pass should the production domain/links be switched. Keep Bolt available for rollback until the new URL has been confirmed with members.

## Separation verification

- Supabase edition: this repository, Supabase backend, Cloudflare Pages project `supertechai-supabase`.
- Appwrite edition: its own source/configuration/backend and existing Pages project; no changes in this migration.
