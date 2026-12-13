import SwiftUI
import WebKit
import LiveKit

private let appwriteEndpoint = "https://fra.cloud.appwrite.io/v1"
private let appwriteProjectID = "6b06de46003dde834eb6"
private let independentAPI = "https://supertechai-independent-api.mikedavid45.workers.dev"
private let superTechWeb = URL(string: "https://main.supertechai.pages.dev/")!

struct RootView: View {
    @State private var tab = 0
    @State private var email = ""
    @State private var password = ""
    @State private var meetingID = ""
    @State private var jwt: String?
    @State private var room: Room?
    @State private var connected = false
    @State private var sharing = false
    @State private var busy = false
    @State private var status = "Sign in with your approved SuperTech AI member account."

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 10) {
                tabButton("SuperTech AI", index: 0)
                tabButton("Meetings & screen share", index: 1)
            }
            .padding(12)
            .background(Color.black)

            if tab == 0 {
                SuperTechWebView(url: superTechWeb)
                    .ignoresSafeArea(edges: .bottom)
            } else {
                meetingPanel
            }
        }
        .background(Color(red: 0.035, green: 0.045, blue: 0.08))
        .preferredColorScheme(.dark)
    }

    private func tabButton(_ title: String, index: Int) -> some View {
        Button { tab = index } label: {
            Text(title).font(.system(size: 14, weight: .semibold))
                .frame(maxWidth: .infinity).padding(.vertical, 12)
                .background(tab == index ? Color(red: 0.05, green: 0.42, blue: 0.82) : Color.white.opacity(0.08))
                .clipShape(RoundedRectangle(cornerRadius: 12))
        }.buttonStyle(.plain)
    }

    private var meetingPanel: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text("SUPERTECH AI CONNECT").font(.title2.bold()).foregroundStyle(.white)
                Text("Join a live meeting and share your iPhone or iPad screen.").foregroundStyle(.white.opacity(0.72))
                Text(status).font(.subheadline).foregroundStyle(.cyan)
                if jwt == nil {
                    TextField("Member email", text: $email).textContentType(.username).keyboardType(.emailAddress).textInputAutocapitalization(.never).textFieldStyle(.roundedBorder)
                    SecureField("Password", text: $password).textContentType(.password).textFieldStyle(.roundedBorder)
                    actionButton(busy ? "Signing in…" : "Sign in", disabled: busy || email.isEmpty || password.isEmpty) {
                        busy = true
                        Task {
                            defer { busy = false }
                            do {
                                try await signIn()
                                password = ""
                                status = "Signed in. Enter the ID of an active meeting."
                            } catch { status = error.localizedDescription }
                        }
                    }
                } else {
                    TextField("Live meeting ID", text: $meetingID).textFieldStyle(.roundedBorder).textInputAutocapitalization(.never)
                    if !connected {
                        actionButton(busy ? "Connecting…" : "Join meeting", disabled: busy || meetingID.isEmpty) {
                            busy = true
                            Task {
                                defer { busy = false }
                                do { try await joinMeeting(); status = "Connected. You can now share your screen." }
                                catch { status = error.localizedDescription }
                            }
                        }
                    }
                    if connected && !sharing {
                        actionButton("Share screen", disabled: false) {
                            Task {
                                do {
                                    try await room?.localParticipant.setScreenShare(enabled: true)
                                    sharing = true
                                    status = "Screen sharing started. You may switch to another app."
                                } catch { status = error.localizedDescription }
                            }
                        }
                    }
                    if connected && sharing {
                        actionButton("Stop sharing", disabled: false) {
                            Task {
                                do {
                                    try await room?.localParticipant.setScreenShare(enabled: false)
                                    sharing = false
                                    status = "Screen sharing stopped."
                                } catch { status = error.localizedDescription }
                            }
                        }
                    }
                    if connected {
                        actionButton("Leave meeting", disabled: false) {
                            Task { await leaveMeeting() }
                        }
                    }
                    actionButton("Sign out", disabled: false) {
                        Task { await leaveMeeting(); jwt = nil; status = "Signed out." }
                    }
                }
            }
            .padding(22)
        }
    }

    private func actionButton(_ title: String, disabled: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title).fontWeight(.semibold).frame(maxWidth: .infinity).padding()
                .background(Color(red: 0.04, green: 0.39, blue: 0.82))
                .clipShape(RoundedRectangle(cornerRadius: 12))
        }.disabled(disabled).opacity(disabled ? 0.55 : 1)
    }

    private func requestJSON(_ url: URL, body: [String: String], headers: [String: String]) async throws -> [String: Any] {
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.httpBody = try JSONSerialization.data(withJSONObject: body)
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        headers.forEach { request.setValue($1, forHTTPHeaderField: $0) }
        let (data, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse else { throw URLError(.badServerResponse) }
        let payload = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
        guard (200..<300).contains(http.statusCode) else {
            throw NSError(domain: "SuperTechAI", code: http.statusCode, userInfo: [NSLocalizedDescriptionKey: payload["detail"] as? String ?? payload["error"] as? String ?? "Request failed (HTTP \(http.statusCode))."])
        }
        return payload
    }

    private func signIn() async throws {
        let sessionURL = URL(string: "\(appwriteEndpoint)/account/sessions/email")!
        let session = try await requestJSON(sessionURL, body: ["email": email.trimmingCharacters(in: .whitespacesAndNewlines), "password": password], headers: ["X-Appwrite-Project": appwriteProjectID])
        guard let secret = session["secret"] as? String, !secret.isEmpty else { throw NSError(domain: "SuperTechAI", code: 1, userInfo: [NSLocalizedDescriptionKey: "Appwrite did not return a session."]) }
        let jwtURL = URL(string: "\(appwriteEndpoint)/account/jwts")!
        let result = try await requestJSON(jwtURL, body: [:], headers: ["X-Appwrite-Project": appwriteProjectID, "X-Appwrite-Session": secret])
        guard let token = result["jwt"] as? String, !token.isEmpty else { throw NSError(domain: "SuperTechAI", code: 2, userInfo: [NSLocalizedDescriptionKey: "Appwrite did not issue an API JWT."]) }
        jwt = token
    }

    private func joinMeeting() async throws {
        guard let jwt else { throw URLError(.userAuthenticationRequired) }
        let url = URL(string: "\(independentAPI)/api/connect/meetings/\(meetingID.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? meetingID)/join")!
        let credentials = try await requestJSON(url, body: [:], headers: ["Authorization": "Bearer \(jwt)"])
        guard let serverURL = credentials["serverUrl"] as? String, let token = credentials["token"] as? String else { throw NSError(domain: "SuperTechAI", code: 3, userInfo: [NSLocalizedDescriptionKey: "Meeting credentials were not returned."]) }
        let liveRoom = Room()
        try await liveRoom.connect(url: serverURL, token: token)
        room = liveRoom
        connected = true
    }

    private func leaveMeeting() async {
        try? await room?.localParticipant.setScreenShare(enabled: false)
        await room?.disconnect()
        room = nil
        connected = false
        sharing = false
    }
}

struct SuperTechWebView: UIViewRepresentable {
    let url: URL
    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.allowsInlineMediaPlayback = true
        configuration.mediaTypesRequiringUserActionForPlayback = []
        let view = WKWebView(frame: .zero, configuration: configuration)
        view.scrollView.contentInsetAdjustmentBehavior = .never
        view.load(URLRequest(url: url))
        return view
    }
    func updateUIView(_ uiView: WKWebView, context: Context) {}
}
