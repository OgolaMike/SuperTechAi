# SuperTech AI for iOS

This is the iPhone and iPad companion for the Appwrite edition of SuperTech AI.

## App experience
- The **SuperTech AI** tab loads the complete existing member platform from https://main.supertechai.pages.dev/.
- The **Meetings & screen share** tab signs in through the same Appwrite project, obtains a short-lived Appwrite JWT, joins the existing Cloudflare Worker meeting endpoint, and connects to the existing LiveKit Cloud room.
- LiveKit's iOS SDK publishes screen sharing. The included ReplayKit Broadcast Upload Extension supports sharing other apps while SuperTech AI is backgrounded on supported iOS versions. On iOS 27+, LiveKit can use Apple's in-process ScreenCaptureKit path where available.
- The Appwrite project and Cloudflare Worker remain the source of truth. This app does not depend on the separate Bolt/Supabase edition.

## Project generation and build
Install Xcode and XcodeGen, then run:
```sh
cd ios-native
xcodegen generate
xcodebuild -project SuperTechAI.xcodeproj -scheme SuperTechAI -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO build
```
CI runs the same simulator build on macOS. A simulator build cannot validate real ReplayKit broadcasting; that requires a physical iPhone/iPad.

## Apple account requirements
- App Store distribution and TestFlight require the owner's Apple Developer Program membership, App ID registration, provisioning profiles, and signing.
- Register the App Group `group.com.supertechai.app` for both the app and broadcast extension.
- Enable the Broadcast Upload Extension capability and App Groups for both targets.
- The CI simulator build is unsigned and is not an installable TestFlight package.

## Device acceptance
1. Install a signed development build on a physical iPhone and iPad.
2. Sign in to the embedded website and verify the member's sections.
3. Sign in to native meeting access with an approved member account.
4. Join an active meeting and start screen broadcast; switch to another app and verify participants see the display.
5. Stop broadcasting, leave, test camera/microphone, interruptions, backgrounding, network loss, and iOS versions supported by the release.

## Known follow-up
The embedded website and native meeting tab currently have separate sign-in screens. A secure shared session handoff can be implemented after the first device-tested build. Release signing, App Store Connect, and TestFlight distribution are not configured in this repository.
