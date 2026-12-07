# Appwrite-backed browser push subscriptions

This API stores authenticated members' browser PushSubscriptions for the Android/PWA Web Push delivery path. It does not send notifications yet.

## Cloudflare Worker configuration

Add these Worker secrets/variables (never expose them as Vite/browser variables):

- `PUSH_SUBSCRIPTIONS_TABLE_ID`: Appwrite TablesDB table ID for browser push subscriptions.
- `PUSH_SUBSCRIPTION_ENCRYPTION_KEY`: a random 32-byte AES key encoded as unpadded base64url.\n- `VAPID_PUBLIC_KEY`: the public half of the VAPID key pair, encoded as unpadded base64url. The current frontend uses it to request a browser subscription; VAPID sending is not implemented yet. Keep the VAPID private key secret for the future delivery implementation.

The existing `APPWRITE_API_KEY` must have read, create, update, and delete access to this table. Keep it server-side.

## Appwrite table schema

Create a private TablesDB table in the configured Appwrite database with ID matching `PUSH_SUBSCRIPTIONS_TABLE_ID`. Required columns:

| Column | Type | Required | Notes |
|---|---|---:|---|
| `user_id` | varchar (36) | yes | Appwrite account ID |
| `encrypted_subscription` | varchar (4096) | yes | AES-256-GCM encrypted JSON, IV and ciphertext |
| `created_at` | datetime or varchar (40) | yes | ISO timestamp |

The row ID is the first 32 hexadecimal characters of SHA-256 of the browser subscription endpoint (a deterministic 128-bit identifier within Appwrite's row-ID length limit). Row permissions are empty; access is performed only by the Worker using its server-side Appwrite API key. The Worker checks the authenticated account ID on every read, update, and delete. Subscription endpoint and keys are encrypted before storage.

## API

Base URL: `https://supertechai-independent-api.mikedavid45.workers.dev`

Both methods require `Authorization: Bearer <Appwrite JWT>`. The Worker validates the JWT against Appwrite and requires approved membership.

- `POST /api/push/subscription` JSON body: `{ "subscription": PushSubscription.toJSON() }`
- `DELETE /api/push/subscription` JSON body: `{ "subscription": PushSubscription.toJSON() }`

POST validates HTTPS endpoint and browser key formats, encrypts the complete subscription, then creates or updates the member-owned row. DELETE removes only a row owned by the authenticated member.

## Remaining work before notifications can be enabled

1. Configure and provision the table and Worker secrets.
2. Add a user-gesture browser permission + `PushManager.subscribe()` flow in the Appwrite frontend, using `account.createJWT()` to call the Worker.
3. Add VAPID-based encrypted Web Push delivery in a server-side Worker route, plus invalid-subscription cleanup and rate limiting.
4. Connect News Intelligence and trading alert events to the delivery service.
5. Test on an installed Android PWA and a desktop browser, including unsubscribe and notification-click routing.

Do not report background push as operational until these steps have passed real-device tests.
