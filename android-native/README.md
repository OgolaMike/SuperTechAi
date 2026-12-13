# SuperTech AI for Android

This is the single Android application for the existing Appwrite edition of SuperTech AI.

## App experience
- The **SuperTech AI** tab opens the complete existing production web experience inside the Android app, including the dashboard, signals, Crypto, Deriv, Market Analysis, AI Companion, News, Academy, Messenger, community, membership, finance and administration sections according to the signed-in member's permissions.
- The **Meetings & screen share** tab provides the native LiveKit Android screen-capture path. Android MediaProjection consent allows a member to share the phone display, including another app such as MT5, while connected to a SuperTech Connect meeting.
- The web app and its Appwrite/Cloudflare services remain the source of truth. This APK does not create a second database or use the separate Bolt/Supabase edition.

## Build
Open this directory in Android Studio with JDK 17 and Android SDK 35, sync Gradle, then build the app debug variant. CI builds and uploads the debug APK. Release signing and Play distribution are not configured yet.

## Important integration notes
- The web experience is loaded from https://main.supertechai.pages.dev/ so web fixes and feature updates remain available without rebuilding the APK.
- Native meeting access currently has its own Appwrite sign-in form. Sharing one authenticated session between the web session and the native LiveKit SDK is a follow-up integration task.
- File picking and WebView camera/microphone permission requests are supported by the Android shell, subject to Android system permissions and the website's own browser-compatible flows.
- Screen capture is user-consented. Android displays its capture indicator and secure app windows may block capture.

## Device acceptance
1. Install the APK and confirm the complete SuperTech AI website loads and member sign-in works.
2. Navigate through the member's available sections, including Messenger and community.
3. Open Meetings & screen share, sign in with an approved member account, and join an active meeting.
4. Tap Share screen, approve Android's system prompt, switch to MT5, and verify other participants see the shared display.
5. Stop sharing and verify the screen-share track disappears.
6. Test Android 14/15, file selection, camera/microphone permissions, rotation, backgrounding, permission denial and network loss.

## Release hardening still required
Single-session handoff between web and native meeting access, encrypted session persistence, native push-notification verification, release signing, and Play distribution. The debug APK is for testing, not a production store release.
