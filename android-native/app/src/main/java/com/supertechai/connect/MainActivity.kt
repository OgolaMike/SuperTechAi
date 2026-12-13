package com.supertechai.connect

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.media.projection.MediaProjectionManager
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope
import io.livekit.android.LiveKit
import io.livekit.android.room.Room
import io.livekit.android.room.track.screencapture.ScreenCaptureParams
import kotlinx.coroutines.launch

private const val APP_URL = "https://main.supertechai.pages.dev/"

class MainActivity : ComponentActivity() {
    private lateinit var webView: WebView
    private var liveRoom: Room? = null
    private var pendingServerUrl = ""
    private var pendingToken = ""
    private var pendingFileChooser: ValueCallback<Array<Uri>>? = null
    private var pendingWebPermission: PermissionRequest? = null

    private val captureLauncher = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val data = result.data
        if (result.resultCode != Activity.RESULT_OK || data == null) {
            pendingServerUrl = ""
            pendingToken = ""
            notifyPage(false, "Android screen-capture permission was declined.")
            return@registerForActivityResult
        }
        lifecycleScope.launch {
            try {
                val room = LiveKit.create(applicationContext)
                room.connect(pendingServerUrl, pendingToken)
                liveRoom = room
                val started = room.localParticipant.setScreenShareEnabled(
                    true,
                    ScreenCaptureParams(mediaProjectionPermissionResultData = data)
                )
                if (!started) throw IllegalStateException("LiveKit could not publish the screen.")
                pendingServerUrl = ""
                pendingToken = ""
                notifyPage(true, "Screen sharing is live. You can switch to MT5.")
            } catch (error: Exception) {
                liveRoom?.disconnect()
                liveRoom = null
                pendingServerUrl = ""
                pendingToken = ""
                notifyPage(false, error.message ?: "Could not start Android screen sharing.")
            }
        }
    }

    private val filePicker = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val uris = if (result.resultCode == Activity.RESULT_OK) {
            result.data?.let { intent ->
                intent.clipData?.let { clip ->
                    Array(clip.itemCount) { index -> clip.getItemAt(index).uri }
                } ?: intent.data?.let { arrayOf(it) }
            }
        } else null
        pendingFileChooser?.onReceiveValue(uris)
        pendingFileChooser = null
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.decorView.systemUiVisibility = (
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or
                View.SYSTEM_UI_FLAG_FULLSCREEN or
                View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or
                View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or
                View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION or
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE
            )

        webView = WebView(this)
        webView.settings.javaScriptEnabled = true
        webView.settings.domStorageEnabled = true
        webView.settings.mediaPlaybackRequiresUserGesture = false
        webView.settings.allowFileAccess = false
        webView.settings.javaScriptCanOpenWindowsAutomatically = false
        webView.addJavascriptInterface(NativeBridge(), "SuperTechNative")
        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val uri = request.url
                return uri.scheme != "https" || uri.host != "main.supertechai.pages.dev"
            }
        }
        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                view: WebView,
                filePathCallback: ValueCallback<Array<Uri>>,
                fileChooserParams: FileChooserParams
            ): Boolean {
                pendingFileChooser?.onReceiveValue(null)
                pendingFileChooser = filePathCallback
                val intent = Intent(Intent.ACTION_GET_CONTENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "*/*"
                    putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                }
                filePicker.launch(Intent.createChooser(intent, "Choose files to share"))
                return true
            }

            override fun onPermissionRequest(request: PermissionRequest) {
                runOnUiThread {
                    val required = request.resources.mapNotNull { resource ->
                        when (resource) {
                            PermissionRequest.RESOURCE_AUDIO_CAPTURE -> Manifest.permission.RECORD_AUDIO
                            PermissionRequest.RESOURCE_VIDEO_CAPTURE -> Manifest.permission.CAMERA
                            else -> null
                        }
                    }.distinct()
                    if (required.all { ContextCompat.checkSelfPermission(this@MainActivity, it) == PackageManager.PERMISSION_GRANTED }) {
                        request.grant(request.resources)
                    } else {
                        pendingWebPermission = request
                        requestPermissions(required.toTypedArray(), 7102)
                    }
                }
            }
        }
        setContentView(webView)
        if (savedInstanceState == null) webView.loadUrl(APP_URL) else webView.restoreState(savedInstanceState)
    }

    inner class NativeBridge {
        @JavascriptInterface
        fun startScreenShare(serverUrl: String, token: String) {
            runOnUiThread {
                if (serverUrl.isBlank() || token.isBlank()) {
                    notifyPage(false, "Screen-sharing credentials are missing.")
                    return@runOnUiThread
                }
                if (liveRoom != null) {
                    notifyPage(true, "Screen sharing is already active.")
                    return@runOnUiThread
                }
                pendingServerUrl = serverUrl
                pendingToken = token
                try {
                    val manager = getSystemService(MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
                    notifyPage(false, "Android is opening the screen-capture permission prompt. Choose Start now to share.")
                    captureLauncher.launch(manager.createScreenCaptureIntent())
                } catch (error: Exception) {
                    pendingServerUrl = ""
                    pendingToken = ""
                    notifyPage(false, error.message ?: "Android could not open the screen-capture permission prompt.")
                }
            }
        }

        @JavascriptInterface
        fun stopScreenShare() {
            runOnUiThread { stopNativeShare() }
        }
    }

    private fun stopNativeShare() {
        lifecycleScope.launch {
            try {
                liveRoom?.localParticipant?.setScreenShareEnabled(false)
                liveRoom?.disconnect()
                liveRoom = null
                notifyPage(false, "Screen sharing stopped.")
            } catch (error: Exception) {
                notifyPage(false, error.message ?: "Could not stop screen sharing.")
            }
        }
    }

    private fun notifyPage(active: Boolean, message: String) {
        val safeMessage = message.replace("\\", "\\\\").replace("'", "\\'").replace("\n", " ")
        webView.post {
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('supertech-native-screen-share',{detail:{active:$active,message:'$safeMessage'}}));",
                null
            )
        }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == 7102) {
            val request = pendingWebPermission
            pendingWebPermission = null
            if (request != null && grantResults.isNotEmpty() && grantResults.all { it == PackageManager.PERMISSION_GRANTED }) {
                request.grant(request.resources)
            } else request?.deny()
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        webView.saveState(outState)
        super.onSaveInstanceState(outState)
    }

    @Suppress("DEPRECATION")
    override fun onBackPressed() {
        if (::webView.isInitialized && webView.canGoBack()) webView.goBack() else super.onBackPressed()
    }

    override fun onDestroy() {
        liveRoom?.let { room -> lifecycleScope.launch { room.disconnect() } }
        liveRoom = null
        if (::webView.isInitialized) webView.destroy()
        super.onDestroy()
    }
}
