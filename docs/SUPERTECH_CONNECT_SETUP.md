# SuperTech Connect deployment setup (Appwrite edition)

SuperTech Connect is isolated to the Appwrite edition. It uses the authenticated independent Worker and private Appwrite TablesDB rows; it does not use Supabase.

## 1. Provision the private Appwrite schema

Run from the repository root with an Appwrite server API key that has TablesDB schema permissions:

```bash
APPWRITE_API_KEY=... npm run provision:connect
```

The provisioner creates four private, row-secured tables: `connect_posts`, `connect_comments`, `connect_events`, and `connect_attendance`. It is idempotent and creates schema only. After this PR is merged, the repository Actions workflow named “Provision Appwrite SuperTech Connect” can run it with the explicit confirmation input set to yes. That workflow uses the existing APPWRITE_API_KEY repository secret and does not write member content.

## 2. Configure LiveKit Cloud

Create a LiveKit project and copy its WebSocket URL, API key, and API secret. The API secret must remain server-side.

Set the public endpoint in `workers/independent-api/wrangler.toml`:

```toml
LIVEKIT_URL = "wss://YOUR_PROJECT.livekit.cloud"
```

Set secrets for the Worker (never commit these values):

```bash
npx wrangler secret put LIVEKIT_API_KEY --config workers/independent-api/wrangler.toml
npx wrangler secret put LIVEKIT_API_SECRET --config workers/independent-api/wrangler.toml
```

The client loads the LiveKit browser SDK at runtime from esm.sh. The browser receives only short-lived, room-scoped participant tokens minted by the authenticated Worker. Member IDs are used as opaque participant identities; display names are separate.

## 3. Release gates

Before enabling production meetings:

- Provision and verify the four private Appwrite tables.
- Configure LiveKit URL, API key, and API secret in the Worker.
- Deploy the Worker and the Appwrite Pages build.
- Test two approved member accounts in separate browsers/devices.
- Verify camera, microphone, screen sharing, host moderation, room isolation, class start-window enforcement, and attendance writes.
- Confirm denied access for pending/suspended members and non-admin attempts to schedule classes.
- Test on Android Chrome and Safari/iOS.

## Current feature scope

This first implementation provides member-authenticated community posts and comments, admin-scheduled classes/meetings, room-scoped LiveKit tokens, live audio/video, screen sharing, and attendance records.

Recording/egress, replay publishing, media attachments, reactions, moderation queues, and in-room text chat are not included in this first implementation and must not be advertised as available until separately built and tested.
