package com.supertechai.connect

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.pm.PackageManager
import android.media.projection.MediaProjectionManager
import android.net.Uri
import android.os.Bundle
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.weight
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.unit.dp
import androidx.lifecycle.lifecycleScope
import io.livekit.android.LiveKit
import io.livekit.android.room.Room
import io.livekit.android.room.track.screencapture.ScreenCaptureParams
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.IOException

private const val APPWRITE_ENDPOINT = "https://fra.cloud.appwrite.io/v1"
private const val APPWRITE_PROJECT_ID = "6b06de46003dde834eb6"
private const val INDEPENDENT_API = "https://supertechai-independent-api.mikedavid45.workers.dev"
private const val SUPERTECH_WEB = "https://main.supertechai.pages.dev/"

class MainActivity : ComponentActivity() {
    private val http = OkHttpClient()
    private var apiJwt: String? = null
    private var liveRoom: Room? = null

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme {
                var activeTab by remember { mutableStateOf("app") }
                var email by remember { mutableStateOf("") }
                var password by remember { mutableStateOf("") }
                var meetingId by remember { mutableStateOf("") }
                var status by remember { mutableStateOf("Sign in with your approved SuperTech AI member account.") }
                var signedIn by remember { mutableStateOf(false) }
                var connected by remember { mutableStateOf(false) }
                var sharing by remember { mutableStateOf(false) }
                var busy by remember { mutableStateOf(false) }
                var webView by remember { mutableStateOf<WebView?>(null) }
                var fileChooserCallback by remember { mutableStateOf<ValueCallback<Array<Uri>>?>(null) }
                var pendingWebPermission by remember { mutableStateOf<PermissionRequest?>(null) }

                val filePicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris ->
                    fileChooserCallback?.onReceiveValue(uris.toTypedArray())
                    fileChooserCallback = null
                }
                val webPermissionLauncher = rememberLauncherForActivityResult(
                    ActivityResultContracts.RequestMultiplePermissions()
                ) { result ->
                    val request = pendingWebPermission
                    if (request != null) {
                        val allGranted = result.values.all { it }
                        if (allGranted) request.grant(request.resources) else request.deny()
                    }
                    pendingWebPermission = null
                }
                val screenCaptureLauncher = rememberLauncherForActivityResult(
                    ActivityResultContracts.StartActivityForResult()
                ) { result ->
                    val data = result.data
                    if (result.resultCode != Activity.RESULT_OK || data == null) {
                        status = "Screen capture permission was declined."
                        return@rememberLauncherForActivityResult
                    }
                    lifecycleScope.launch {
                        try {
                            val room = liveRoom ?: error("Join the meeting before sharing.")
                            val started = room.localParticipant.setScreenShareEnabled(
                                true,
                                ScreenCaptureParams(mediaProjectionPermissionResultData = data)
                            )
                            sharing = started
                            status = if (started) "Screen sharing is live. You can switch to MT5." else "LiveKit could not publish your screen."
                        } catch (error: Exception) {
                            sharing = false
                            status = error.message ?: "Could not start screen sharing."
                        }
                    }
                }

                BackHandler(enabled = activeTab == "app" && webView?.canGoBack() == true) {
                    webView?.goBack()
                }

                Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
                    Column(modifier = Modifier.fillMaxSize()) {
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp),
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Button(
                                modifier = Modifier.weight(1f),
                                onClick = { activeTab = "app" },
                                enabled = activeTab != "app"
                            ) { Text("SuperTech AI") }
                            OutlinedButton(
                                modifier = Modifier.weight(1f),
                                onClick = { activeTab = "connect" },
                                enabled = activeTab != "connect"
                            ) { Text("Meetings & screen share") }
                        }

                        if (activeTab == "app") {
                            AndroidView(
                                modifier = Modifier.fillMaxSize(),
                                factory = { context ->
                                    WebView(context).apply {
                                        settings.javaScriptEnabled = true
                                        settings.domStorageEnabled = true
                                        settings.databaseEnabled = true
                                        settings.mediaPlaybackRequiresUserGesture = false
                                        settings.javaScriptCanOpenWindowsAutomatically = true
                                        webViewClient = WebViewClient()
                                        webChromeClient = object : WebChromeClient() {
                                            override fun onShowFileChooser(
                                                view: WebView?,
                                                callback: ValueCallback<Array<Uri>>?,
                                                params: FileChooserParams?
                                            ): Boolean {
                                                fileChooserCallback?.onReceiveValue(null)
                                                fileChooserCallback = callback
                                                filePicker.launch(arrayOf("*/*"))
                                                return true
                                            }

                                            override fun onPermissionRequest(request: PermissionRequest) {
                                                val requested = request.resources
                                                val needsCamera = requested.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)
                                                val needsMic = requested.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)
                                                val missing = mutableListOf<String>()
                                                if (needsCamera && checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
                                                    missing.add(Manifest.permission.CAMERA)
                                                }
                                                if (needsMic && checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                                                    missing.add(Manifest.permission.RECORD_AUDIO)
                                                }
                                                if (missing.isEmpty()) request.grant(requested)
                                                else {
                                                    pendingWebPermission?.deny()
                                                    pendingWebPermission = request
                                                    webPermissionLauncher.launch(missing.toTypedArray())
                                                }
                                            }
                                        }
                                        webView = this
                                        loadUrl(SUPERTECH_WEB)
                                    }
                                },
                                update = { view -> if (view.url.isNullOrBlank()) view.loadUrl(SUPERTECH_WEB) }
                            )
                        } else {
                            Column(
                                modifier = Modifier.fillMaxSize().padding(20.dp),
                                verticalArrangement = Arrangement.spacedBy(14.dp)
                            ) {
                                Text("SUPERTECH AI CONNECT", style = MaterialTheme.typography.headlineSmall)
                                Text("Join a live meeting and share your Android screen, including another app such as MT5.", style = MaterialTheme.typography.bodyMedium)
                                Text(status, style = MaterialTheme.typography.bodyMedium)

                                if (!signedIn) {
                                    OutlinedTextField(email, { email = it }, label = { Text("Member email") }, modifier = Modifier.fillMaxWidth())
                                    OutlinedTextField(password, { password = it }, label = { Text("Password") }, modifier = Modifier.fillMaxWidth())
                                    Button(enabled = !busy && email.isNotBlank() && password.isNotBlank(), onClick = {
                                        busy = true
                                        lifecycleScope.launch {
                                            try {
                                                signIn(email.trim(), password)
                                                signedIn = true
                                                password = ""
                                                status = "Signed in. Enter the ID of a live SuperTech Connect meeting."
                                            } catch (error: Exception) {
                                                status = error.message ?: "Sign-in failed."
                                            } finally { busy = false }
                                        }
                                    }) { Text(if (busy) "Signing in…" else "Sign in") }
                                } else {
                                    OutlinedTextField(meetingId, { meetingId = it }, label = { Text("Live meeting ID") }, modifier = Modifier.fillMaxWidth())
                                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                        Button(enabled = !busy && !connected && meetingId.isNotBlank(), onClick = {
                                            busy = true
                                            lifecycleScope.launch {
                                                try {
                                                    joinMeeting(meetingId.trim())
                                                    connected = true
                                                    status = "Connected. Tap Share screen and approve Android's capture prompt."
                                                } catch (error: Exception) {
                                                    status = error.message ?: "Could not join the meeting."
                                                } finally { busy = false }
                                            }
                                        }) { Text(if (busy) "Connecting…" else "Join meeting") }

                                        Button(enabled = connected && !sharing, onClick = {
                                            val manager = getSystemService(MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
                                            screenCaptureLauncher.launch(manager.createScreenCaptureIntent())
                                        }) { Text("Share screen") }
                                    }
                                    Button(enabled = connected && sharing, onClick = {
                                        lifecycleScope.launch {
                                            try {
                                                liveRoom?.localParticipant?.setScreenShareEnabled(false)
                                                sharing = false
                                                status = "Screen sharing stopped."
                                            } catch (error: Exception) {
                                                status = error.message ?: "Could not stop screen sharing."
                                            }
                                        }
                                    }) { Text("Stop sharing") }
                                    Button(enabled = connected, onClick = {
                                        lifecycleScope.launch {
                                            liveRoom?.disconnect()
                                            liveRoom = null
                                            connected = false
                                            sharing = false
                                            status = "You left the meeting."
                                        }
                                    }) { Text("Leave meeting") }
                                    OutlinedButton(onClick = {
                                        lifecycleScope.launch {
                                            liveRoom?.disconnect()
                                            liveRoom = null
                                            apiJwt = null
                                            connected = false
                                            sharing = false
                                            signedIn = false
                                            status = "Signed out of native meeting access."
                                        }
                                    }) { Text("Sign out of meeting access") }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    private suspend fun signIn(email: String, password: String) {
        val session = requestJson(
            "$APPWRITE_ENDPOINT/account/sessions/email",
            JSONObject().put("email", email).put("password", password),
            mapOf("X-Appwrite-Project" to APPWRITE_PROJECT_ID)
        )
        val secret = session.optString("secret")
        if (secret.isBlank()) throw IOException("Appwrite did not return a session.")
        val jwt = requestJson(
            "$APPWRITE_ENDPOINT/account/jwts",
            JSONObject(),
            mapOf("X-Appwrite-Project" to APPWRITE_PROJECT_ID, "X-Appwrite-Session" to secret)
        ).optString("jwt")
        if (jwt.isBlank()) throw IOException("Appwrite did not issue an API JWT.")
        apiJwt = jwt
    }

    private suspend fun joinMeeting(meetingId: String) {
        val jwt = apiJwt ?: throw IOException("Please sign in again.")
        val payload = requestJson(
            "$INDEPENDENT_API/api/connect/meetings/$meetingId/join",
            JSONObject(),
            mapOf("Authorization" to "Bearer $jwt")
        )
        val url = payload.optString("serverUrl")
        val token = payload.optString("token")
        if (url.isBlank() || token.isBlank()) throw IOException(payload.optString("error", "Meeting credentials were not returned."))
        val room = LiveKit.create(applicationContext)
        room.connect(url, token)
        liveRoom = room
    }

    private suspend fun requestJson(url: String, body: JSONObject, headers: Map<String, String>): JSONObject =
        withContext(Dispatchers.IO) {
            val request = Request.Builder().url(url)
                .post(body.toString().toRequestBody("application/json".toMediaType()))
                .apply { headers.forEach { (key, value) -> header(key, value) } }
                .build()
            http.newCall(request).execute().use { response ->
                val text = response.body?.string().orEmpty()
                val payload = if (text.isBlank()) JSONObject() else JSONObject(text)
                if (!response.isSuccessful) {
                    val detail = payload.optString("detail").ifBlank { payload.optString("error") }
                    throw IOException(detail.ifBlank { "Request failed (HTTP " + response.code + ")." })
                }
                payload
            }
        }

    override fun onDestroy() {
        liveRoom?.let { room -> lifecycleScope.launch { room.disconnect() } }
        apiJwt = null
        super.onDestroy()
    }
}
