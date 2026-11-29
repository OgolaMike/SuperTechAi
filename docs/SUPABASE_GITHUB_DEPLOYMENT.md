# Supabase Edge Function deployment from GitHub

The Supabase edition can publish Edge Function changes directly from GitHub. Bolt.new is not required for deployment.

## Required GitHub Actions secrets

In the repository, open **Settings → Secrets and variables → Actions** and add:

- `SUPABASE_ACCESS_TOKEN`: a Supabase personal access token with permission to deploy functions.
- `SUPABASE_PROJECT_ID`: the project reference for the Supabase edition (the short project ref, not the project URL).

Do not add the service-role key for this workflow. The deployment token is used only by the Supabase CLI.

## When deployment runs

- A push to `main` that changes `supabase/functions/**`, `supabase/config.toml`, or this workflow deploys the Edge Functions.
- A manual run is available through **Actions → Deploy Supabase Edge Functions → Run workflow**, and is restricted to `main`.
- The command deploys all functions in `supabase/functions` and uses the repository's `supabase/config.toml` settings.
- The workflow does not use `--prune`, so it does not delete remote functions that are absent from the repository.
- Database migrations and project secrets are not deployed or modified by this workflow.

## Scanner crossover safeguards

The scanner regression tests cover:
- not treating the first candle in a fetched trend as a new crossover;
- retaining the latest actual BUY/SELL transition in confirmed candle history; and
- ignoring a still-forming candle.

The scanner now requests up to 1,000 candles for M30, H1, H4 and D1 so the primary signal frames have a deeper history window. Other synthetic frames remain bounded by their source-candle limits and the scanner's runtime budget.
