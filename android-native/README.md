# SuperTech Connect for Android

Native Android companion for the existing Appwrite + Cloudflare Worker + LiveKit meeting service. Android MediaProjection consent is required to share MT5 or another app; the web/PWA runtime cannot replace this native capability.

## Current scaffold
- Native Appwrite email/password sign-in and short-lived Appwrite JWT exchange.
- Joins an existing meeting using `POST /api/connect/meetings/{meetingId}/join`.
- Connects to the same LiveKit room and publishes the phone display after Android's system capture prompt.
- No LiveKit API key or secret is embedded in the app.

## Build
Open this directory in Android Studio with JDK 17 and Android SDK 35, sync Gradle, then build the app debug variant. Release signing and Play distribution are not configured yet.

## Device validation
1. Sign in with an approved, email-verified member account.
2. Join an active meeting using its meeting ID.
3. Tap Share screen and approve Android's prompt.
4. Switch to MT5 and verify other participants see the published screen.
5. Stop sharing and verify the track disappears.
6. Test Android 14/15, rotation, backgrounding, permission denial, network loss, and host end-meeting behavior.

## Release hardening still required
Encrypted session persistence, sign-out/session revocation, web-to-app links, participant video rendering, microphone/camera controls, release signing, and Play distribution. Screen capture remains user-consented; Android displays its capture indicator and secure app windows may block capture.
