# SuperTech AI Appwrite Push function

This function is deliberately separate from `supabase/functions/push`. It uses Appwrite Messaging and sends only to Appwrite users whose member profile is approved.

## Appwrite Console function settings

Create or update the Appwrite Function dedicated to SuperTech AI Push:

- **Runtime:** Node.js 22
- **Root directory:** `functions/appwrite-push`
- **Entrypoint:** `src/main.js`
- **Build command:** leave empty (no external packages are required)
- **Execute access:** do not grant public execution; requests must carry the server-to-server token.

The previous deployment error, “No files found in the source archive at the configured root directory”, means the Console's configured root did not point to a directory containing source files. Set the root directory above before creating a deployment from this repository's source archive.

## Function environment variables

Set these in the Appwrite Function's Variables/Secrets settings:

- `APPWRITE_ENDPOINT=https://fra.cloud.appwrite.io/v1`
- `APPWRITE_PROJECT_ID=6b06de46003dde834eb6`
- `APPWRITE_DATABASE_ID=6b06e4d900325c304d98`
- `MEMBER_PROFILES_TABLE_ID=6b074d7f001787b0d0c8`
- `APPWRITE_API_KEY`: server-side API key with only the required table read and messaging write scopes.
- `SUPERTECH_NOTIFICATION_TOKEN`: a long, random server-to-server secret.

Never put either secret in Vite variables or the browser. The caller must keep the notification token server-side.

## Request contract

POST JSON:

```json
{
  "title": "News alert",
  "body": "A high-impact event has been released.",
  "users": ["APPWRITE_USER_ID"],
  "data": { "type": "news", "path": "/news" }
}
```

Header: `X-SuperTech-Notification-Token: <server-only-secret>`

The function validates the caller, content, recipient IDs, and payload size; checks every recipient against the Appwrite member profile table; and sends only to approved members through Appwrite Messaging. It does not support arbitrary topics or unfiltered broadcasts.

## Important delivery prerequisites and platform limitation

Appwrite Push must be enabled as a provider in Appwrite Messaging.

The current SuperTech AI product is a web app used in an Android browser, not a native Android application. Appwrite's Web SDK can receive messages while the web page is open, but Appwrite documents that mobile browsers do not display its Web SDK notifications. Do not promise Android-browser background notifications from this function.

For reliable background notifications on Android when members use the website/PWA, implement the standard browser Web Push flow separately:
- Generate and protect VAPID public/private keys.
- Add a service worker push and notificationclick handler.
- Request browser notification permission from a user gesture.
- Store each browser PushSubscription in the Appwrite database with per-user ownership permissions.
- Send encrypted Web Push payloads from a server-side worker using the VAPID private key.
- Add unsubscribe, expired-subscription cleanup, and delivery-failure handling.

The Appwrite Push function in this directory is useful for Appwrite SDK clients (including native Android) and connected Appwrite user sessions. It is not, by itself, the Android-browser Web Push implementation. No client subscription or background web-push capability is claimed until that separate flow is built and tested.
