# Appwrite Business and Academy Release Plan

Target production edition: https://main.supertechai.pages.dev/
Verified frontend source: `OgolaMike/SuperTechAi`, branch `appwrite-membership-approval`.
Verified source head at plan creation: `62a9c4a0e613792913cc22e2b7fbfc67db0d7d40`.
Verified Pages workflow: `.github/workflows/deploy-appwrite-pages.yml` explicitly guards the Appwrite release branch and deploys Cloudflare Pages project `supertechai`.
Verified Worker source: `workers/independent-api/`; Worker deployment workflow is separate.

Implementation branch: `feat/appwrite-business-academy-release-20261212`.
Production branch and deployment remain untouched.

## Verified current gaps
- The active `SuperTechAcademy.tsx` imports Supabase and obtains Academy video metadata and signed URLs from Supabase Storage. This must be replaced on the Appwrite edition.
- The Appwrite Worker already has a business-finance handler and owner/referral handler. Reuse and harden these server-side routes rather than creating a second finance implementation.
- `MarketingStudio.tsx` imports Supabase and persists campaign drafts through Supabase; no Appwrite campaign API has been verified yet.
- `FinancePanel.tsx` is Supabase-backed. `IndependentFinancePanel.tsx` uses the independent API but is a read-only member ledger/commission view. Admin finance, deposit verification and withdrawals require careful audit before any enablement.
- The deployment workflow is branch-guarded. Changes must be validated against the exact `appwrite-membership-approval` source before any release.

## Owners and governance
- Preserve exactly five owner teams and company-level oversight.
- Member assignment, owner activation/deactivation, team membership and audit history must use Appwrite-backed server routes.
- Enforce authorization server-side; never trust client-side role flags.
- Preserve member records and referral relationships.
- Acceptance: unauthorized users cannot read or mutate owner controls; administrative changes are auditable.

## Marketing
- Remove Supabase dependencies from the Appwrite edition's marketing path.
- Add Appwrite-backed campaign drafts, history, audience selection and server-side AI generation.
- Distinguish draft/exported/queued/published; only mark delivery confirmed when a provider confirms it.
- Acceptance: create, edit, save, reload and export without Supabase requests.

## Finance
- Preserve immutable ledger semantics and derive balances from posted entries.
- Verify TRC20 token contract, destination, amount, confirmation and transaction uniqueness server-side before crediting.
- Preserve commissions: Direct 30%, Infinity 20%, Unilevel 10%, Just 4 You 5%, Company 35%; withdrawal fee 15%.
- Use integer micro-units, idempotency, replay protection, balanced journals, audit history and dual-control payout review.
- Do not enable deposits or payouts until wallet/provider/token/table configuration and production permissions are independently verified.

## Academy videos
- Replace Supabase catalogue and Storage calls in the active Academy component with Appwrite Worker APIs.
- Confirm actual Appwrite video bucket and catalogue schema, signed playback URLs, upload authorization, captions/transcripts and progress persistence.
- Produce original scripts/storyboards/narration assets for core modules.
- Do not label lessons as videos unless a real hosted media asset plays successfully on mobile.

## Release gates
- Appwrite-only build; no Supabase imports/requests in Owners, Marketing, Finance or Academy paths.
- Tests for role authorization, campaign persistence, ledger invariants, idempotency and video metadata/playback.
- Build, typecheck, lint and independent-boundary checks pass.
- Required production secrets and Appwrite table/bucket permissions verified without exposing secrets.
- No production merge/deploy until gates pass and owner explicitly authorizes release.
