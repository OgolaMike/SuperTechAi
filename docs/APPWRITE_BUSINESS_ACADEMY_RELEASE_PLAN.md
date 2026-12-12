# Appwrite Business and Academy Release Plan

Target edition: Appwrite / Cloudflare Pages at https://main.supertechai.pages.dev/
Base commit: 47a7d88bb3406766dcb22e7ae383728cdcce4c66

This work is isolated on `feat/appwrite-business-academy-release`. It must not change the Bolt/Supabase edition or production until explicitly reviewed and approved.

## Owners and governance
- Keep the five owner teams and company-level oversight visible to authorized company administrators.
- Implement member assignment, owner activation/deactivation, team membership and audit history through Appwrite-backed APIs only.
- Enforce authorization server-side; never trust client-side role flags.
- Preserve member records and existing referral relationships.
- Acceptance: unauthorized members cannot read or mutate owner controls; every administrative change is auditable.

## Marketing
- Remove Supabase dependencies from the Appwrite edition's marketing path.
- Provide Appwrite-backed campaign drafts, campaign history, audience selection, creative/copy generation through configured server-side AI, and clear publish/export states.
- Do not claim a campaign was sent or published unless a connected delivery provider confirms it.
- Acceptance: create, edit, save, reload and export a campaign with no Supabase calls.

## Finance
- Keep the existing immutable-ledger design and derive balances from posted ledger entries.
- Verify TRC20 token contract, destination, exact amount, confirmation status and transaction uniqueness server-side before crediting.
- Preserve agreed commission allocations: Direct 30%, Infinity 20%, Unilevel 10%, Just 4 You 5%, Company 35%.
- Apply the 15% withdrawal fee in integer arithmetic; show gross, fee and net.
- Require company review/dual control for payouts; never store wallet private keys in the Worker.
- Do not accept deposits or enable payouts until company wallet, TRON provider key, canonical token contract and required Appwrite tables are configured and independently verified.
- Acceptance: idempotency, concurrent replay protection, balanced journals, authorization isolation, fee boundary tests and auditable reversals all pass.

## Academy videos
- Connect the active Academy screen to the Appwrite video catalogue and playback endpoints.
- Provide playable lesson entries, duration, captions/transcripts, progress tracking and resume support.
- Produce original lesson scripts, storyboards and narration assets for core modules.
- Do not label a lesson as a video until a real playable media asset exists and playback is verified. If only interactive visual lessons are available, label them accurately.
- Acceptance: each published lesson has a valid media URL, successful playback on mobile, captions/transcript and persisted progress.

## Release gates
- Appwrite-only build; no Supabase imports or requests on these paths.
- Automated tests for permissions, API validation, ledger invariants, idempotency and video playback metadata.
- Build and lint pass.
- Required secrets and production table security verified without exposing secrets.
- No production merge/deploy until the release gates pass and the owner explicitly authorizes release.


## Repository boundary verification — hold implementation

The repository root on this branch contains the Vite/React application with `src/lib/supabase.ts`, a `supabase/` directory and no `workers/independent-api/` directory. The active `src/components/SuperTechAcademy.tsx` also reads `academy_videos` and signs media URLs using Supabase Storage. This is evidence that this checkout is the Supabase/Bolt codebase, not the Appwrite/Cloudflare Pages source of truth.

Therefore this branch is documentation-only until the Appwrite edition's actual source repository or deployment source is identified. Do not implement Owners, Marketing, Finance or Academy against this tree and do not merge/deploy it to the Appwrite Pages site. The Academy component here may be improved separately for the Bolt edition, but that is outside this Appwrite release.

Required next step: identify the exact GitHub repository/branch or Cloudflare Pages connected source for `https://main.supertechai.pages.dev/`, then create the implementation branch from that source. The Worker hostname alone does not establish that the frontend source is in this repository.
