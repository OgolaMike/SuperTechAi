# SuperTech Connect and Messenger deployment setup (Appwrite edition)

SuperTech Connect and SuperTech Messenger run on the Appwrite edition only. Authenticated requests use the independent Cloudflare Worker and private Appwrite TablesDB/Storage resources. The Messenger does not use Supabase.

## 1. Provision private Appwrite resources

Run from the repository root with an Appwrite server API key that has TablesDB and Storage permissions:

```bash
APPWRITE_API_KEY=... npm run provision:connect
```

The idempotent provisioner creates/verifies private, row-secured tables for:
- Community posts, comments, classes/meetings and attendance.
- Private one-to-one conversations, messages and calls.
- Unique member usernames.
- Browser push subscriptions.

It also creates/verifies the private `connect-media` Storage bucket. The bucket accepts common image, video, audio and document formats up to 20 MiB. Profile photos use the same private bucket with per-member file permissions and are limited in the UI to JPG, PNG or WebP images up to 5 MiB. Existing messages are preserved; new attachment metadata columns are optional for backward compatibility. The provisioner does not create, edit or delete member content.

After merge, the GitHub Actions workflow **Provision Appwrite SuperTech Connect** can run with the explicit confirmation input set to `yes`. It uses the repository's `APPWRITE_API_KEY` secret.

## 2. Configure LiveKit audio, video and screen sharing

Create a LiveKit project and copy its WebSocket URL, API key and API secret. Configure:
- `LIVEKIT_URL` as the project's `wss://...` endpoint in `workers/independent-api/wrangler.toml`.
- `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` as Cloudflare Worker secrets.

```bash
npx wrangler secret put LIVEKIT_API_KEY --config workers/independent-api/wrangler.toml
npx wrangler secret put LIVEKIT_API_SECRET --config workers/independent-api/wrangler.toml
```

The browser receives only short-lived, room-scoped tokens. Screen sharing is available in LiveKit rooms, including one-to-one Messenger calls. The operating system/browser controls the share picker; users can select a screen or supported app/window such as MT5. Screen capture availability depends on browser and OS support. Android and iOS browsers may restrict app/window sharing; latest Chrome on a supported desktop provides the broadest support.

## 3. Configure background call and message notifications

The service worker already handles Web Push notifications. Messenger uses VAPID and an Appwrite subscription registry; it does not use the Supabase push service.

Generate a fresh VAPID key pair on a trusted local machine:

```bash
node scripts/generate-messenger-vapid.mjs
```

The script prints three values. Store them in the Cloudflare Worker environment (never commit the private JWK):

```bash
npx wrangler secret put VAPID_PRIVATE_KEY --config workers/independent-api/wrangler.toml
npx wrangler secret put VAPID_PUBLIC_KEY --config workers/independent-api/wrangler.toml
npx wrangler secret put VAPID_SUBJECT --config workers/independent-api/wrangler.toml
```

Paste the matching generated value at each prompt. The subject should be a valid contact URI such as `mailto:supertechai.254@gmail.com`. Deploy the Worker after setting all three. Members then open Messenger and select **Enable call alerts**, granting browser notification permission. Incoming calls and new messages can then wake the installed PWA through the browser's push service, subject to OS/browser battery and notification settings. A browser permission prompt alone is not enough; all three VAPID values must be configured.

## 4. Release validation

Before production use:
- Verify every Appwrite table and the private media bucket.
- Configure and verify LiveKit and VAPID Worker secrets.
- Test unique usernames and duplicate rejection with two separate approved accounts.
- Test text, photo, video, audio/voice-note and document uploads, including denied file types and files over 20 MiB.
- Verify private attachment downloads are denied to non-participants.
- Verify sent/read receipts on both accounts.
- Test incoming call notifications with the PWA closed, then accept and end calls.
- Test camera, microphone, screen sharing, room isolation and reconnect behaviour on Android Chrome and desktop Chrome.
- Verify denied access for pending/suspended members.

## Security and feature scope

- All API routes require a valid Appwrite session JWT and approved membership.
- Message and attachment records are private server-side Appwrite data; media is streamed only after verifying the requesting account is a conversation participant.
- The Worker keeps Appwrite and LiveKit server credentials out of the browser.
- Web Push is opt-in and requires the VAPID configuration above.
- Current chat transport is authenticated and private, but it is **not yet end-to-end encrypted**. Server-side access controls are not a substitute for E2EE. Do not describe Messenger as having WhatsApp-level E2EE until client-side key exchange, multi-device key recovery, identity verification and independent cryptographic review are complete.
- Group conversations, group calls, encrypted backups, message editing/deletion, disappearing messages and full call history are not part of this release.
- Recording/egress and replay publishing are not enabled.
