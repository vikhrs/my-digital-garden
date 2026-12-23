package com.arevchat.app

import android.Manifest.permission.*
import android.app.*
import android.content.*
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.util.Rational
import android.media.*
import android.net.Uri
import android.os.*
import android.provider.MediaStore
import android.provider.Settings
import android.webkit.*
import android.widget.Toast
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.Button
import android.view.Gravity
import android.graphics.Color
import android.graphics.Rect
import android.view.View
import java.util.concurrent.atomic.AtomicBoolean
import org.json.JSONObject
import com.google.firebase.messaging.FirebaseMessaging
import com.google.android.gms.auth.api.identity.Identity
import com.google.android.gms.auth.api.identity.AuthorizationRequest
import com.google.android.gms.auth.api.identity.AuthorizationResult
import com.google.android.gms.common.api.Scope
import java.io.ByteArrayInputStream
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

class MainActivity : Activity() {
    private val attachmentSaver by lazy { AttachmentSaver(this) }
    private val host = "appassets.androidplatform.net"
    private val address = "https://appassets.androidplatform.net/index.html"
    private lateinit var web: WebView
    private lateinit var root:FrameLayout
    private var incomingOverlay:View?=null
    private var incomingId:String?=null
    private var pipCallId:String?=null
    private var hostCallId:String?=null
    private var incomingColors:Pair<Int,Int>?=null
    private lateinit var sound: CallSound
    @Volatile private var trusted = false
    private var startupUiReady = false
    private var launchCover: FrameLayout? = null
    private var launchPaintedAt = -1L
    private var launchRevealQueued = false
    private var launchPage = 0
    private var permissionAction: (() -> Unit)? = null
    private var pausedForPush = false
    private val wakeHandler = Handler(Looper.getMainLooper())
    private var stopWake: Runnable? = null
    private var pushTokenInFlight = false
    private var lastPushTokenAt = 0L
    private val captureQueue = ArrayDeque<PermissionRequest>()
    private var capture: PermissionRequest? = null
    private var driveRequestPage: Int? = null
    private var pickerReply: ValueCallback<Array<Uri>>? = null
    private val asked by lazy { getSharedPreferences("permission-history", MODE_PRIVATE) }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if(Build.VERSION.SDK_INT>=31)splashScreen.setOnExitAnimationListener { splash ->
            splash.animate().alpha(0f).setDuration(110L).withEndAction { splash.remove() }.start()
        }
        sound = CallSound(this,getSystemService(AudioManager::class.java))
        PushState.channel(this)
        PushState.onIncoming = { runOnUiThread {
            if (trusted) {
                deliverPushDecisions()
                web.evaluateJavascript("window.__arevResumeCalls?.()",null)
            }
        } }
        PushState.onMessage = { runOnUiThread { enrichWhileAlive() } }
        PushState.onDeclined = { id -> runOnUiThread { if (trusted) web.evaluateJavascript("window.__arevRemoteDecline?.(${JSONObject.quote(id)})",null) } }
        setTaskDescription(ActivityManager.TaskDescription("ArevChat",PushState.icon(this), android.graphics.Color.BLACK))
        web = WebView(this)
        web.setBackgroundColor(android.graphics.Color.rgb(11,12,15))
        root=FrameLayout(this)
        root.addView(web,FrameLayout.LayoutParams(-1,-1))
        web.addOnLayoutChangeListener { _, l, t, r, b, ol, ot, or, ob ->
            if(Build.VERSION.SDK_INT>=26 && !isInPictureInPictureMode && pipCallId!=null &&
                (l!=ol || t!=ot || r!=or || b!=ob)) setVideoPip(pipCallId)
        }
        showLaunchCover()
        setContentView(root)
        WebView.setWebContentsDebuggingEnabled(false)
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = true
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            setSupportMultipleWindows(false)
        }
        web.addJavascriptInterface(CallBridge(this), "AndroidCall")
        web.addJavascriptInterface(HostBridge(this), "AndroidHost")
        web.addJavascriptInterface(PushBridge(this), "AndroidPush")
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (!request.isForMainFrame) return true
                val u = request.url
                if (sameOrigin(u) && u.path == "/index.html") return false
                if (request.hasGesture() && u.scheme == "https") {
                    runCatching { startActivity(Intent(Intent.ACTION_VIEW, u)) }
                }
                return true
            }
            override fun onPageStarted(view: WebView, url: String, favicon: android.graphics.Bitmap?) {
                val u = Uri.parse(url)
                trusted = sameOrigin(u) && u.path == "/index.html"
                launchPage++
                launchRevealQueued = false
                startupUiReady = false
                hostCallId=null
                setVideoPip(null)
                ActiveCallService.stop(this@MainActivity)
                removeIncoming()
                sound.setRoute("off")
            }
            override fun onPageFinished(view: WebView, url: String) {
                if (trusted && sameOrigin(Uri.parse(url)) && Uri.parse(url).path == "/index.html") {
                    deliverPushDecisions()
                    view.evaluateJavascript("window.__arevResumeCalls?.()",null)
                }
            }
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                val u = request.url
                if (!sameOrigin(u)) return null
                val p = u.path?.removePrefix("/") ?: ""
                if (p.isBlank() || p.split('/').any { it.isBlank() || it == "." || it == ".." || !it.matches(Regex("[A-Za-z0-9._-]+")) })
                    return missing()
                val mime = when (p.substringAfterLast('.')) {
                    "html" -> "text/html"; "js" -> "text/javascript"; "css" -> "text/css"
                    "jpg", "jpeg" -> "image/jpeg"; "png" -> "image/png"
                    "webmanifest" -> "application/manifest+json"; else -> "application/octet-stream"
                }
                val headers = if (p == "index.html") mapOf("Content-Security-Policy" to
                    "frame-src 'none'; child-src 'none'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'") else emptyMap()
                return try {
                    WebResourceResponse(mime, if (mime.startsWith("text/") || p.endsWith(".webmanifest")) "UTF-8" else null,
                        200, "OK", headers, assets.open("www/$p"))
                } catch (_: java.io.IOException) { missing() }
            }
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) {
                val requested = request.resources.filter { it in capturePermissions }.distinct()
                if (!trusted || !sameOrigin(request.origin) || requested.isEmpty()) { request.deny(); return }
                if (requested.map { capturePermissions.getValue(it) }.all(::has)) {
                    request.grant(requested.toTypedArray())
                } else {
                    captureQueue.addLast(request)
                    drainCapture()
                }
            }
            override fun onPermissionRequestCanceled(request: PermissionRequest) {
                if (capture === request) capture = null
                captureQueue.remove(request)
            }
            override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                if (!trusted || pickerReply != null) {
                    callback.onReceiveValue(null)
                    return true
                }
                pickerReply = callback
                val types = params.acceptTypes.flatMap { it.split(',') }.map { it.trim() }
                    .filter { it.isNotBlank() }.map { t ->
                        if (t.startsWith(".")) MimeTypeMap.getSingleton().getMimeTypeFromExtension(t.drop(1)) ?: "*/*" else t
                    }.distinct()
                val multiple = params.mode == FileChooserParams.MODE_OPEN_MULTIPLE
                // The system pickers grant access to the selected URIs, not the whole library.
                if (types.toSet() == setOf("image/*", "video/*")) {
                    if (!openMixedGallery(multiple)) openPicker(multiple, types)
                    return true
                }
                if (types.isEmpty() || types == listOf("*/*")) {
                    openPicker(multiple, types)
                    return true
                }
                val gallery = types.any { it.startsWith("image/") || it.startsWith("video/") }
                val read = if (!gallery) emptyList() else when {
                    Build.VERSION.SDK_INT >= 34 -> listOf(READ_MEDIA_IMAGES, READ_MEDIA_VIDEO, READ_MEDIA_VISUAL_USER_SELECTED)
                    Build.VERSION.SDK_INT >= 33 -> listOf(READ_MEDIA_IMAGES, READ_MEDIA_VIDEO)
                    else -> listOf(READ_EXTERNAL_STORAGE)
                }
                val launch = { openPicker(multiple, types) }
                if (read.contains(READ_MEDIA_VISUAL_USER_SELECTED) && has(READ_MEDIA_VISUAL_USER_SELECTED)) launch()
                else ask(read, GALLERY) {
                    if (read.isNotEmpty() && read.none(::has)) {
                        AlertDialog.Builder(this@MainActivity)
                            .setMessage("Полный доступ к фото и видео не выдан. Можно выбрать отдельные файлы в системном окне.")
                            .setPositiveButton("Выбрать файлы") { _, _ -> launch() }
                            .setNeutralButton("Настройки") { _, _ -> finishPicker(null); openSettings() }
                            .setNegativeButton("Отмена") { _, _ -> finishPicker(null) }
                            .setOnCancelListener { finishPicker(null) }.show()
                    } else launch()
                }
                return true
            }
        }
        web.loadUrl(address)
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus && ::web.isInitialized) web.post { askStartupPermission() }
    }

    private fun drainCapture() {
        if (permissionAction != null || capture != null || captureQueue.isEmpty() || isDestroyed) return
        val req = captureQueue.removeFirst()
        if (!trusted || !sameOrigin(req.origin)) { req.deny(); drainCapture(); return }
        val allowed = req.resources.filter { it in capturePermissions }.distinct()
        val needed = allowed.map { capturePermissions.getValue(it) }.distinct()
        capture = req
        ask(needed,CAPTURE) {
            if (capture === req) {
                capture = null
                if (trusted && needed.all(::has)) req.grant(allowed.toTypedArray())
                else {
                    req.deny()
                    if (trusted) explain(needed,captureError(CAMERA in needed))
                }
            }
            drainCapture()
        }
    }

    // The app-owned cover also works when Android skips its system splash.
    private fun showLaunchCover() {
        val bg = Color.rgb(11,12,15)
        fun dp(value: Int) = (value * resources.displayMetrics.density + .5f).toInt()
        val cover = FrameLayout(this).apply { setBackgroundColor(bg); isClickable = true }
        val icon = ImageView(this).apply {
            setImageResource(R.drawable.arev_launch_round)
            outlineProvider = object : android.view.ViewOutlineProvider() {
                override fun getOutline(view: View, outline: android.graphics.Outline) {
                    outline.setOval(0, 0, view.width, view.height)
                }
            }
            clipToOutline = true
            scaleType = ImageView.ScaleType.FIT_CENTER
            contentDescription = "ArevChat"
        }
        cover.addView(icon,FrameLayout.LayoutParams(dp(76),dp(76),Gravity.CENTER))
        root.addView(cover,FrameLayout.LayoutParams(-1,-1))
        launchCover = cover
        cover.viewTreeObserver.addOnPreDrawListener(object : android.view.ViewTreeObserver.OnPreDrawListener {
            override fun onPreDraw(): Boolean {
                cover.viewTreeObserver.removeOnPreDrawListener(this)
                launchPaintedAt = SystemClock.uptimeMillis()
                return true
            }
        })
        val retry = Button(this).apply {
            text = if (resources.configuration.localesCompatLanguage() == "ru") "Повторить" else "Try again"
            setOnClickListener {
                visibility = View.GONE
                web.reload()
                cover.postDelayed({ if (launchCover === cover) visibility = View.VISIBLE }, 12000L)
            }
        }
        val retryParams = FrameLayout.LayoutParams(-2,-2,Gravity.CENTER).apply { topMargin = dp(148) }
        cover.addView(retry,retryParams)
        retry.visibility = View.GONE
        cover.postDelayed({ if (launchCover === cover) retry.visibility = View.VISIBLE },12000L)
    }

    private fun Configuration.localesCompatLanguage(): String =
        if (Build.VERSION.SDK_INT >= 24) locales[0].language else @Suppress("DEPRECATION") locale.language

    internal fun launchShellRendered() = runOnUiThread {
        if (!::web.isInitialized || !trusted || isFinishing || isDestroyed || launchRevealQueued) return@runOnUiThread
        launchRevealQueued = true
        val page = launchPage
        web.postVisualStateCallback(1, object : WebView.VisualStateCallback() {
            override fun onComplete(requestId: Long) {
                if (!trusted || isFinishing || isDestroyed || page != launchPage) return
                val delay = if (launchCover == null) 0L else if (launchPaintedAt < 0L) 200L
                            else (launchPaintedAt + 165L - SystemClock.uptimeMillis()).coerceAtLeast(0L)
                web.postDelayed({
                    if (!trusted || isFinishing || isDestroyed || page != launchPage) return@postDelayed
                    launchCover?.let { root.removeView(it) }
                    launchCover = null
                    web.evaluateJavascript("window.__arevLaunchReveal?.()", null)
                },delay)
            }
        })
    }

    internal fun startupRendered() = runOnUiThread {
        if (!::web.isInitialized || !trusted || isFinishing || isDestroyed || startupUiReady) return@runOnUiThread
        web.postVisualStateCallback(0, object : WebView.VisualStateCallback() {
            override fun onComplete(requestId: Long) {
                if (!trusted || isFinishing || isDestroyed) return
                startupUiReady = true
                askStartupPermission()
            }
        })
    }

    private fun askStartupPermission() {
        if (!startupUiReady || launchCover != null || isFinishing || isDestroyed || !hasWindowFocus() || permissionAction != null) return
        val sdk = Build.VERSION.SDK_INT
        val gallery = when {
            sdk >= 34 && has(READ_MEDIA_VISUAL_USER_SELECTED) -> emptyList()
            sdk >= 34 -> listOf(READ_MEDIA_IMAGES, READ_MEDIA_VIDEO, READ_MEDIA_VISUAL_USER_SELECTED)
            sdk >= 33 -> listOf(READ_MEDIA_IMAGES, READ_MEDIA_VIDEO)
            else -> listOf(READ_EXTERNAL_STORAGE)
        }
        val groups = listOf(
            listOf(CAMERA),
            listOf(RECORD_AUDIO),
            if (sdk >= 33) listOf(POST_NOTIFICATIONS) else emptyList(),
            gallery
        )
        val step = asked.getInt(STARTUP_PROGRESS, 0)
        if (step !in groups.indices) {
            return
        }
        ask(groups[step], STARTUP) {
            // Advance after Android returns a result, including denial or cancellation.
            // No repeated startup prompt after the user has made their choice.
            asked.edit().putInt(STARTUP_PROGRESS, step + 1).apply()
            if (!isFinishing && !isDestroyed) web.post { askStartupPermission() }
        }
    }

    private fun sameOrigin(u: Uri) =
        u.scheme == "https" && u.host == host && (u.port == -1 || u.port == 443) && u.userInfo == null
    private fun missing() = WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
        emptyMap(), ByteArrayInputStream(ByteArray(0)))
    private fun has(permission: String) = checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED
    private fun blocked(permission: String) =
        !has(permission) && asked.getBoolean(permission, false) && !shouldShowRequestPermissionRationale(permission)

    private fun ask(list: List<String>, code: Int, after: () -> Unit) {
        val missing = list.filterNot(::has)
        if (missing.isEmpty() || missing.all(::blocked) || permissionAction != null) {
            after()
            return
        }
        val askNow = missing.filterNot(::blocked).toTypedArray()
        permissionAction = after
        asked.edit().apply { askNow.forEach { putBoolean(it, true) } }.apply()
        requestPermissions(askNow, code)
    }
    override fun onRequestPermissionsResult(code: Int, permissions: Array<String>, results: IntArray) {
        super.onRequestPermissionsResult(code, permissions, results)
        if (code !in CAPTURE..NOTIFY && code != STARTUP) return
        val action = permissionAction
        permissionAction = null
        action?.invoke()
        drainCapture()
    }
    private fun explain(needed: List<String>, message: String) {
        if (isFinishing || isDestroyed) return
        AlertDialog.Builder(this).setMessage(message +
            if (needed.any(::blocked)) " Android больше не показывает запрос. Разрешение можно включить в настройках." else "")
            .setPositiveButton("Настройки") { _, _ -> openSettings() }
            .setNegativeButton("Не сейчас", null).show()
    }
    private fun openSettings() {
        startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", packageName, null)))
    }
    internal fun openAppPermissions() = runOnUiThread { if (trusted) openSettings() }
    internal fun openCallSettings() = runOnUiThread {
        if (!trusted) return@runOnUiThread
        if (Build.VERSION.SDK_INT >= 34 && !getSystemService(NotificationManager::class.java).canUseFullScreenIntent()) {
            runCatching { startActivity(Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT,
                Uri.fromParts("package",packageName,null))) }.onFailure { openSettings() }
        } else if (Build.VERSION.SDK_INT >= 26) {
            startActivity(Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
                .putExtra(Settings.EXTRA_APP_PACKAGE,packageName)
                .putExtra(Settings.EXTRA_CHANNEL_ID,PushState.CALLS))
        } else openSettings()
    }
    private fun openMixedGallery(multiple: Boolean): Boolean {
        if (Build.VERSION.SDK_INT < 33) return false
        return try {
            // With no MIME filter the photo picker shows both photos and videos.
            val intent = Intent(MediaStore.ACTION_PICK_IMAGES)
            if (multiple) intent.putExtra(MediaStore.EXTRA_PICK_IMAGES_MAX, minOf(30, MediaStore.getPickImagesMaxLimit()))
            startActivityForResult(intent, PICK)
            true
        } catch (_: ActivityNotFoundException) {
            false
        } catch (_: SecurityException) {
            false
        }
    }
    private fun openPicker(multiple: Boolean, types: List<String>) {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = types.singleOrNull() ?: "*/*"
            if (types.size > 1 && "*/*" !in types) putExtra(Intent.EXTRA_MIME_TYPES, types.toTypedArray())
            putExtra(Intent.EXTRA_ALLOW_MULTIPLE, multiple)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        try { startActivityForResult(intent, PICK) }
        catch (_: ActivityNotFoundException) {
            finishPicker(null)
            Toast.makeText(this, "Не нашлось приложения для выбора файлов.", Toast.LENGTH_LONG).show()
        }
    }
    override fun onActivityResult(code: Int, result: Int, data: Intent?) {
        super.onActivityResult(code, result, data)
        if(code == GOOGLE_DRIVE_AUTH) {
            if(result!=RESULT_OK || data==null) finishDriveAuth(null,"google_cancelled")
            else runCatching { Identity.getAuthorizationClient(this).getAuthorizationResultFromIntent(data) }
                .onSuccess { finishDriveResult(it) }.onFailure { finishDriveAuth(null) }
            return
        }
        if(code == SAVE_DOCUMENT) {
            attachmentSaver.result(if(result==RESULT_OK) data?.data else null)
            return
        }
        if (code != PICK) return
        val items = if (result == RESULT_OK && trusted && data != null) {
            val clip = data.clipData
            (if (clip != null) (0 until clip.itemCount).map { clip.getItemAt(it).uri }
                else listOfNotNull(data.data)).filter {
                it.scheme == "content" && it.authority != "$packageName.files" &&
                    runCatching { contentResolver.openAssetFileDescriptor(it, "r")?.use { true } ?: false }.getOrDefault(false)
            }.distinct().toTypedArray().takeIf { it.isNotEmpty() }
        } else null
        finishPicker(items)
    }
    internal fun authorizeDrive() = runOnUiThread {
        if(!trusted || driveRequestPage!=null) return@runOnUiThread
        driveRequestPage=launchPage
        val request=AuthorizationRequest.builder().setRequestedScopes(listOf(Scope(DRIVE_APPDATA))).build()
        runCatching {
            Identity.getAuthorizationClient(this).authorize(request)
                .addOnSuccessListener(this) { result ->
                    if(!trusted || driveRequestPage!=launchPage) { finishDriveAuth(null); return@addOnSuccessListener }
                    if(result.hasResolution()) {
                        val pending=result.pendingIntent
                        if(pending==null) finishDriveAuth(null)
                        else runCatching { startIntentSenderForResult(pending.intentSender,GOOGLE_DRIVE_AUTH,null,0,0,0) }
                            .onFailure { finishDriveAuth(null) }
                    } else finishDriveResult(result)
                }.addOnFailureListener(this) { finishDriveAuth(null) }
        }.onFailure { finishDriveAuth(null) }
    }
    private fun finishDriveResult(result:AuthorizationResult) {
        finishDriveAuth(if(result.grantedScopes.contains(DRIVE_APPDATA)) result.accessToken else null)
    }
    private fun finishDriveAuth(token:String?,error:String="google_auth") {
        val page=driveRequestPage; driveRequestPage=null
        if(trusted && page==launchPage) web.evaluateJavascript(
            "window.__arevDriveAuthorized?.(${JSONObject.quote(token ?: "")},${JSONObject.quote(if(token.isNullOrBlank()) error else "")})",null)
    }

    internal fun createDownloadDocument(name: String,mime: String): Boolean {
        return runCatching {
            startActivityForResult(Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType(mime).putExtra(Intent.EXTRA_TITLE,name),SAVE_DOCUMENT)
        }.isSuccess
    }
    internal fun showSaveResult(message: String) = runOnUiThread {
        Toast.makeText(this,message,Toast.LENGTH_SHORT).show()
        if(message=="Файл скачан")PushState.downloaded(this)
    }

    internal fun beginFileSave(name: String,mime: String,size: Long) =
        if(trusted && PushState.inForeground(this)) attachmentSaver.begin(name,mime,size) else ""
    internal fun appendFileSave(id: String,chunk: String) = trusted && attachmentSaver.append(id,chunk)
    internal fun completeFileSave(id: String) = trusted && attachmentSaver.complete(id)
    internal fun abortFileSave(id: String) { if(trusted) attachmentSaver.abort(id) }

    internal fun readNotificationChat(): String = if(trusted) NotificationChat.read(this,intent) else ""
    internal fun consumeNotificationChat(id: String) = runOnUiThread {
        if(trusted) NotificationChat.consume(this,intent,id)
    }
    private fun finishPicker(uris: Array<Uri>?) {
        val reply = pickerReply
        pickerReply = null
        reply?.onReceiveValue(uris)
    }
    // If the existing Activity is still resident, give it a brief chance to decrypt
    // richer notification content. Do not start it from a killed process or keep a service alive.
    private fun enrichWhileAlive() {
        if (!::web.isInitialized || !trusted || PushState.inForeground(this) || isDestroyed || isFinishing) return
        if (pausedForPush) {
            web.resumeTimers()
            web.onResume()
            stopWake?.let(wakeHandler::removeCallbacks)
            stopWake=Runnable {
                if (pausedForPush && !PushState.inForeground(this) && !isDestroyed && ActiveCallService.id==null && !sound.isActive) {
                    web.onPause()
                    web.pauseTimers()
                }
                stopWake=null
            }.also { wakeHandler.postDelayed(it,8500L) }
        }
        web.evaluateJavascript("if(typeof pull==='function')pull()",null)
    }

    override fun onStart() {
        super.onStart()
        if (pausedForPush && ::web.isInitialized) {
            web.resumeTimers()
            web.onResume()
            pausedForPush = false
        }
    }
    override fun onStop() {
        super.onStop()
        if (PushState.handoff(this) && ActiveCallService.id==null) sound.setRoute("off")
        val p = PushState.prefs(this)
        val topic = p.getString("topic", null)
        // An ordinary message push proves nothing about incoming calls.
        // Keep the existing relay fallback until a call alert has reached this account.
        if (::web.isInitialized && topic != null && p.getString("push_call_seen", null) == topic &&
            PushState.canPostCall(this) && ActiveCallService.id==null && !sound.isActive) {
            web.onPause()
            web.pauseTimers()
            pausedForPush = true
        }
    }
    override fun onResume() {
        super.onResume()
        PushState.mainVisible = true
        if(pipCallId!=null&&pipCallId==hostCallId)setVideoPip(pipCallId)
        if (::web.isInitialized) web.post {
            deliverPushDecisions()
            if (trusted) web.evaluateJavascript("window.__arevResumeCalls?.();window.__arevRestoreActiveCall?.()",null)
        }
    }
    override fun onPause() {
        PushState.mainVisible = false
        super.onPause()
    }
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        deliverPushDecisions()
        if(trusted && intent.action == NotificationChat.OPEN) web.evaluateJavascript("window.__arevOpenNotifiedChat?.()",null)
        if(trusted && intent.action == ActiveCallService.OPEN) web.evaluateJavascript("window.__arevExpandCall?.()",null)
    }
    private fun deliverPushDecisions() {
        if (!trusted) return
        PushState.decisions(this).forEach { call ->
            val id = JSONObject.quote(call.optString("cid"))
            val action = JSONObject.quote(call.optString("action"))
            val deadline = call.optLong("expires")
            web.evaluateJavascript("window.__arevPushDecision?.($id,$action,$deadline);", null)
        }
    }

    internal fun installedVersion(): String = if (trusted) BuildConfig.VERSION_NAME else ""
    internal fun pushProject(): String = if (trusted) getString(R.string.project_id) else ""
    internal fun requestPushToken(topic: String) = runOnUiThread {
        if (!trusted || !PushState.validTopic(topic) || !PushState.canPost(this)) return@runOnUiThread
        val preferences = PushState.prefs(this)
        val old = preferences.getString("topic", null)
        if (old != topic) {
            preferences.edit().putString("topic", topic).remove("registration").remove("push_call_seen").apply()
            lastPushTokenAt = 0
        }
        deliverPushDecisions()
        if (pushTokenInFlight || SystemClock.elapsedRealtime() - lastPushTokenAt < 25_000 && lastPushTokenAt != 0L)
            return@runOnUiThread
        pushTokenInFlight = true
        lastPushTokenAt = SystemClock.elapsedRealtime()
        FirebaseMessaging.getInstance().token.addOnCompleteListener(this) { result ->
            pushTokenInFlight = false
            if (trusted && result.isSuccessful && preferences.getString("topic", null) == topic) {
                val token = result.result
                val registeredAt=preferences.getLong("registration_at",0L)
                if (preferences.getString("registration", null) != "$topic:$token" ||
                    System.currentTimeMillis()-registeredAt !in 0L..21_600_000L) {
                    web.evaluateJavascript("window.__arevRegisterFcm?.(${JSONObject.quote(topic)},${JSONObject.quote(token)});", null)
                }
            }
        }
    }
    internal fun registrationConfirmed(topic: String, token: String) = runOnUiThread {
        if (!trusted || token.length !in 24..4096 || PushState.prefs(this).getString("topic", null) != topic)
            return@runOnUiThread
        PushState.prefs(this).edit().putString("registration", "$topic:$token").putLong("registration_at",System.currentTimeMillis()).apply()
    }
    internal fun clearPush() = runOnUiThread {
        if (!trusted) return@runOnUiThread
        hostCallId=null
        setVideoPip(null)
        ActiveCallService.stop(this)
        removeIncoming()
        val prefs = PushState.prefs(this)
        prefs.all.keys.filter { it.startsWith("call:") }.forEach { PushState.finish(this, it.removePrefix("call:")) }
        prefs.edit().remove("topic").remove("registration").remove("push_seen").remove("push_call_seen").apply()
        lastPushTokenAt = 0L
        FirebaseMessaging.getInstance().deleteToken()
    }
    internal fun reportBackgroundCall(cid: String,nick: String,video: Boolean,expires: Long,from: String) = runOnUiThread {
        if (!trusted || !PushState.validCid(cid)) return@runOnUiThread
        val topic = PushState.prefs(this).getString("topic", null) ?: return@runOnUiThread
        val data = mapOf("to" to topic, "nick" to nick.take(80),"from" to from.take(64), "video" to if (video) "1" else "0")
        PushState.showDispatchedCall(this,data,cid,minOf(expires,System.currentTimeMillis()+45_000L))
    }
    internal fun incomingOutcome(cid: String,from: String,nick: String,video: Boolean,kind: String) = runOnUiThread {
        if(!trusted || !PushState.validCid(cid))return@runOnUiThread
        val topic=PushState.prefs(this).getString("topic",null)
        if(kind=="missed")PushState.missed(this,mapOf("to" to topic.orEmpty(),"from" to from.take(64),
            "nick" to nick.take(80),"video" to if(video)"1" else "0"),cid)
        else if(kind=="declined") {
            val ticket=PushState.rememberLocalDecline(this,cid)
            if(ticket.isNotBlank())Thread { PushState.sendDecline(ticket) }.start()
            PushState.declinedNotice(this,cid,from.take(64),nick.take(80),topic)
        }
    }
    internal fun isForeground() = trusted && PushState.inForeground(this)
    internal fun pushRegistered(): Boolean {
        if (!trusted) return false
        val p = PushState.prefs(this)
        val topic = p.getString("topic", null) ?: return false
        return p.getString("registration", null)?.startsWith("$topic:") == true
    }
    internal fun pushFinished(cid: String): Boolean {
        if (!trusted) return true
        val status = PushState.terminal(this,cid) ?: return false
        return status !in setOf("answer","decline") || PushState.current(this,cid) == null
    }
    internal fun remotelyDeclined(cid: String): Boolean =
        trusted && PushState.terminal(this,cid) == "remote-decline"
    internal fun presented(cid: String) = runOnUiThread { if(trusted) PushState.presented(this,cid) }
    internal fun captureError(video: Boolean): String {
        if (!trusted) return ""
        val missing = buildList { if (!has(RECORD_AUDIO)) add("микрофон"); if(video&&!has(CAMERA)) add("камеру") }
        return if (missing.isNotEmpty()) "Разреши доступ: " + missing.joinToString(" и ")
        else "Android не смог включить микрофон или камеру. Проверь системные переключатели конфиденциальности и не заняты ли они другим приложением."
    }
    internal fun finishPushCall(cid: String) = runOnUiThread {
        if (trusted) { PushState.finish(this,cid);if(incomingId==cid)removeIncoming() }
    }

    internal fun activeCall(cid:String,video:Boolean,connected:Boolean) = runOnUiThread {
        if(!trusted||!PushState.validCid(cid)||!has(RECORD_AUDIO))return@runOnUiThread
        if(PushState.inForeground(this)){
            hostCallId=cid
            if(video && has(CAMERA)){
                // Arm while visible and holding the camera, before ICE confirms connection.
                // Home may be pressed before the connected callback reaches the Activity.
                if(pipCallId!=cid)setVideoPip(cid)
            } else if(pipCallId!=null) setVideoPip(null)
        }
        if(ActiveCallService.id==null&&PushState.inForeground(this)) {
            stopWake?.let(wakeHandler::removeCallbacks);stopWake=null
            if(pausedForPush){web.resumeTimers();web.onResume();pausedForPush=false}
            ActiveCallService.start(this,cid,video)
        }
        if(connected){
            ActiveCallService.connected(cid)
            if(video&&hostCallId==cid&&pipCallId!=cid&&PushState.inForeground(this)&&has(CAMERA))setVideoPip(cid)
        }
    }
    internal fun hangUpActiveFromNotification(cid:String) = runOnUiThread {
        if(!trusted || !::web.isInitialized || isFinishing || isDestroyed ||
            cid!=ActiveCallService.id || cid!=hostCallId || !PushState.validCid(cid))return@runOnUiThread
        web.evaluateJavascript("window.__arevHangupActive?.(${JSONObject.quote(cid)})",null)
    }
    internal fun inactiveCall(cid:String) = runOnUiThread {
        if(trusted&&PushState.validCid(cid)){
            if(hostCallId==cid)hostCallId=null
            ActiveCallService.stop(this,cid)
            if(pipCallId==cid){
                setVideoPip(null)
                if(Build.VERSION.SDK_INT>=26&&isInPictureInPictureMode)finish()
            }
        }
    }
    @Suppress("DEPRECATION")
    private fun removeIncoming(){
        incomingOverlay?.let{root.removeView(it)};incomingOverlay=null;incomingId=null
        incomingColors?.let{window.statusBarColor=it.first;window.navigationBarColor=it.second};incomingColors=null
    }
    @Suppress("DEPRECATION")
    internal fun showForegroundIncoming(cid:String):Boolean {
        if(!trusted||!PushState.validCid(cid))return false
        val result=AtomicBoolean(false);val latch=CountDownLatch(1)
        val show=Runnable {
            try {
                if(!trusted||!PushState.inForeground(this)||isFinishing||isDestroyed)return@Runnable
                if(incomingId==cid){result.set(true);return@Runnable}
                val row=PushState.current(this,cid) ?: return@Runnable
                if(row.optString("action").isNotEmpty())return@Runnable
                removeIncoming()
                incomingColors=window.statusBarColor to window.navigationBarColor
                fun choose(accepted:Boolean){
                    if(incomingId!=cid)return
                    removeIncoming()
                    if(trusted)web.evaluateJavascript("window.__arevIncomingChoice?.(${JSONObject.quote(cid)},$accepted)",null)
                }
                val panel=IncomingCallScreen(this).view(row,{choose(true)},{choose(false)})
                incomingOverlay=panel;incomingId=cid
                root.addView(panel,FrameLayout.LayoutParams(-1,-1));result.set(true)
                fun check(){
                    if(incomingId!=cid)return
                    val latest=PushState.current(this,cid)
                    if(latest==null||latest.optString("action").isNotEmpty())removeIncoming()
                    else wakeHandler.postDelayed({check()},600L)
                }
                wakeHandler.postDelayed({check()},600L)
            } finally { latch.countDown() }
        }
        if(Looper.myLooper()==Looper.getMainLooper())show.run()
        else{runOnUiThread(show);latch.await(400,TimeUnit.MILLISECONDS)}
        return result.get()
    }

    private fun canVideoPip():Boolean =
        Build.VERSION.SDK_INT>=26&&packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)
    private fun pipParams(enter:Boolean):PictureInPictureParams{
        val b=PictureInPictureParams.Builder().setAspectRatio(Rational(16,9))
        val bounds=Rect()
        if(enter && ::web.isInitialized && web.getGlobalVisibleRect(bounds) && !bounds.isEmpty)b.setSourceRectHint(bounds)
        if(Build.VERSION.SDK_INT>=31)b.setAutoEnterEnabled(enter).setSeamlessResizeEnabled(true)
        return b.build()
    }
    private fun setVideoPip(cid:String?){
        pipCallId=cid
        if(canVideoPip())runCatching { setPictureInPictureParams(pipParams(cid!=null)) }
    }
    private fun tryVideoPip():Boolean =
        pipCallId!=null&&hostCallId==pipCallId&&canVideoPip()&&
            runCatching { enterPictureInPictureMode(pipParams(true)) }.getOrDefault(false)
    internal fun requestVideoPip(cid:String) = runOnUiThread {
        if(!trusted || !PushState.validCid(cid) || cid!=pipCallId ||
            cid!=hostCallId || isFinishing || isDestroyed || !PushState.inForeground(this))return@runOnUiThread
        if(!tryVideoPip()){
            val message=if(resources.configuration.localesCompatLanguage()=="ru")
                "Разреши режим «Картинка в картинке» для ArevChat в настройках Android."
                else "Allow Picture-in-picture for ArevChat in Android settings."
            Toast.makeText(this,message,Toast.LENGTH_SHORT).show()
        }
    }
    override fun onUserLeaveHint(){
        super.onUserLeaveHint()
        if(Build.VERSION.SDK_INT in 26..30)tryVideoPip()
        // Home minimizes audio to the in-app timer without changing the active call.
        if(trusted && ::web.isInitialized && pipCallId==null && hostCallId!=null)
            web.evaluateJavascript("window.__arevMinimizeAudio?.(false)",null)
    }
    override fun onPictureInPictureModeChanged(inPictureInPictureMode:Boolean,newConfig:Configuration){
        super.onPictureInPictureModeChanged(inPictureInPictureMode,newConfig)
        if(trusted&&::web.isInitialized)web.evaluateJavascript("window.__arevPip?.($inPictureInPictureMode)",null)
    }

    override fun onBackPressed() {
        if(tryVideoPip())return
        if(incomingId!=null){moveTaskToBack(true);return}
        if(ActiveCallService.id!=null || hostCallId!=null){
            if(trusted && ::web.isInitialized) web.evaluateJavascript("window.__arevMinimizeAudio?.() === true") { handled ->
                if(handled!="true" && !isFinishing && !isDestroyed && (ActiveCallService.id!=null || hostCallId!=null))moveTaskToBack(true)
            } else moveTaskToBack(true)
            return
        }
        if (::web.isInitialized && trusted) {
            web.evaluateJavascript("window.arevAbout?.close() === true") { handled ->
                if (handled != "true" && !isFinishing && !isDestroyed) defaultBack()
            }
        } else {
            defaultBack()
        }
    }

    private fun defaultBack() {
        if (::web.isInitialized && web.canGoBack()) web.goBack() else super.onBackPressed()
    }
    override fun onDestroy() {
        attachmentSaver.abandon()
        ActiveCallService.stop(this)
        removeIncoming()
        trusted = false
        permissionAction = null
        wakeHandler.removeCallbacksAndMessages(null)
        captureQueue.forEach { it.deny() }; captureQueue.clear()
        if (!isChangingConfigurations) { PushState.onIncoming = null; PushState.onDeclined = null; PushState.onMessage = null }
        capture?.deny()
        capture = null
        finishPicker(null)
        sound.setRoute("off")
        web.removeJavascriptInterface("AndroidCall")
        web.removeJavascriptInterface("AndroidHost")
        web.removeJavascriptInterface("AndroidPush")
        if (pausedForPush) web.resumeTimers()
        web.destroy()
        super.onDestroy()
    }

    internal fun route(value: String) {
        if (!trusted || value !in setOf("ear", "speaker", "off")) return
        // JavaScript bridges run off the UI thread. Let the route settle before ringback starts.
        if (Looper.myLooper() == Looper.getMainLooper()) {
            sound.setRoute(value)
            return
        }
        val routed = CountDownLatch(1)
        runOnUiThread { try { if (trusted) sound.setRoute(value) } finally { routed.countDown() } }
        routed.await(900, TimeUnit.MILLISECONDS)
    }
    internal fun tone(value: String) = runOnUiThread {
        if (trusted && value in setOf("in", "out", "off")) sound.tone(value)
    }
    internal fun notificationState(): String {
        if (!trusted) return "denied"
        if (Build.VERSION.SDK_INT < 24) return "granted"
        val mgr = getSystemService(NotificationManager::class.java)
        if (Build.VERSION.SDK_INT >= 33 && !has(POST_NOTIFICATIONS)) return "default"
        return if (mgr.areNotificationsEnabled()) "granted" else "denied"
    }
    internal fun requestNotification(id: Int) = runOnUiThread {
        if (!trusted) return@runOnUiThread
        val permissions = if (Build.VERSION.SDK_INT >= 33) listOf(POST_NOTIFICATIONS) else emptyList()
        ask(permissions, NOTIFY) {
            if (trusted) {
                val state = if (notificationState() == "granted") "granted" else "denied"
                web.evaluateJavascript("window.__arevNotificationResult($id,${JSONObject.quote(state)});", null)
                if (state == "denied") explain(permissions, "Разреши уведомления, чтобы ArevChat мог показывать сообщения и звонки.")
            }
        }
    }
    internal fun postNotification(title: String,body: String,tag: String,photo: String = "",owner: String? = null) = runOnUiThread {
        if (!trusted || notificationState() != "granted") return@runOnUiThread
        val mgr = getSystemService(NotificationManager::class.java)
        val sender=when {
            tag.startsWith("arevchat:msg:")->tag.removePrefix("arevchat:msg:").substringBefore(':')
            tag.startsWith("m-")->tag.removePrefix("m-")
            else->null
        }
        val pending=NotificationChat.open(this,sender,owner=owner)
        val isCall = tag == "call"
        val channel = if (isCall) "arevchat-calls" else "arevchat"
        val b = if (Build.VERSION.SDK_INT >= 26) {
            val label = if (isCall) "Входящие звонки" else "Сообщения"
            val config = NotificationChannel(channel, label,
                if (isCall) NotificationManager.IMPORTANCE_LOW else NotificationManager.IMPORTANCE_DEFAULT)
            if (isCall) config.setSound(null, null)
            mgr.createNotificationChannel(config)
            Notification.Builder(this, channel)
        } else Notification.Builder(this).apply {
            if (isCall) setSound(null)
        }
        b.setSmallIcon(R.drawable.notification_icon).setContentTitle(title.take(150))
            .setContentText(body.take(500)).setContentIntent(pending).setAutoCancel(true)
            .setVisibility(Notification.VISIBILITY_PRIVATE)
        val public = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this,channel) else Notification.Builder(this)
        b.setPublicVersion(public.setSmallIcon(R.drawable.notification_icon)
            .setContentTitle("ArevChat").setContentText("Новое сообщение").build())
        if (!isCall && photo.length in 1..100000) {
            runCatching {
                val raw = android.util.Base64.decode(photo,android.util.Base64.NO_WRAP)
                val bounds = android.graphics.BitmapFactory.Options().apply { inJustDecodeBounds = true }
                android.graphics.BitmapFactory.decodeByteArray(raw,0,raw.size,bounds)
                if (bounds.outWidth in 1..360 && bounds.outHeight in 1..360) {
                    android.graphics.BitmapFactory.decodeByteArray(raw,0,raw.size)?.let { image ->
                        b.setLargeIcon(image)
                        val picture = Notification.BigPictureStyle().bigPicture(image).bigLargeIcon(null as android.graphics.Bitmap?)
                        if (Build.VERSION.SDK_INT >= 31) picture.showBigPictureWhenCollapsed(true)
                        b.setStyle(picture)
                    }
                }
            }
        }
        val stable = tag.startsWith("arevchat:msg:") && tag.length <= 180
        if(stable) b.setOnlyAlertOnce(true)
        runCatching { mgr.notify(tag.take(if(stable) 180 else 100), if(stable) 6 else 1, b.build()) }
    }
    companion object {
        private const val CAPTURE = 110
        private const val GALLERY = 111
        private const val NOTIFY = 112
        private const val PICK = 113
        private const val STARTUP = 114
        private const val SAVE_DOCUMENT = 115
        private const val GOOGLE_DRIVE_AUTH = 116
        private const val DRIVE_APPDATA = "https://www.googleapis.com/auth/drive.appdata"
        private const val STARTUP_PROGRESS = "startup-permissions-step-v1"
        private val capturePermissions = mapOf(
            PermissionRequest.RESOURCE_VIDEO_CAPTURE to CAMERA,
            PermissionRequest.RESOURCE_AUDIO_CAPTURE to RECORD_AUDIO
        )
    }
}

class CallBridge(private val activity: MainActivity) {
    @JavascriptInterface fun setRoute(mode: String) { activity.route(mode) }
    @JavascriptInterface fun active(cid:String,video:Boolean,connected:Boolean) { activity.activeCall(cid,video,connected) }
    @JavascriptInterface fun inactive(cid:String) { activity.inactiveCall(cid) }
    @JavascriptInterface fun videoPip(cid:String) { activity.requestVideoPip(cid) }
}
class PushBridge(private val activity: MainActivity) {
    @JavascriptInterface fun projectId(): String = activity.pushProject()
    @JavascriptInterface fun bind(topic: String) { activity.requestPushToken(topic) }
    @JavascriptInterface fun registered(topic: String, token: String) { activity.registrationConfirmed(topic, token) }
    @JavascriptInterface fun clear() { activity.clearPush() }
    @JavascriptInterface fun done(cid: String) { activity.finishPushCall(cid) }
    @JavascriptInterface fun backgroundCall(cid: String,nick: String,video: Boolean,expires: Long,from: String) { activity.reportBackgroundCall(cid,nick,video,expires,from) }
    @JavascriptInterface fun incomingOutcome(cid: String,from: String,nick: String,video: Boolean,kind: String) { activity.incomingOutcome(cid,from,nick,video,kind) }
    @JavascriptInterface fun inForeground(): Boolean = activity.isForeground()
    @JavascriptInterface fun showIncoming(cid:String):Boolean = activity.showForegroundIncoming(cid)
    @JavascriptInterface fun isRegistered(): Boolean = activity.pushRegistered()
    @JavascriptInterface fun notificationChat(): String = activity.readNotificationChat()
    @JavascriptInterface fun consumeNotificationChat(id: String) { activity.consumeNotificationChat(id) }
    @JavascriptInterface fun isFinished(cid: String): Boolean = activity.pushFinished(cid)
    @JavascriptInterface fun remotelyDeclined(cid: String): Boolean = activity.remotelyDeclined(cid)
    @JavascriptInterface fun presented(cid: String) { activity.presented(cid) }
}
class HostBridge(private val activity: MainActivity) {
    @JavascriptInterface fun authorizeDrive() = activity.authorizeDrive()
    @JavascriptInterface fun appVersion(): String = activity.installedVersion()
    @JavascriptInterface fun launchShellRendered() = activity.launchShellRendered()
    @JavascriptInterface fun startupRendered() = activity.startupRendered()
    @JavascriptInterface fun tone(mode: String) { activity.tone(mode) }
    @JavascriptInterface fun notificationState(): String = activity.notificationState()
    @JavascriptInterface fun captureError(video: Boolean): String = activity.captureError(video)
    @JavascriptInterface fun openAppPermissions() { activity.openAppPermissions() }
    @JavascriptInterface fun openCallSettings() { activity.openCallSettings() }
    @JavascriptInterface fun requestNotification(id: Int) { activity.requestNotification(id) }
    @JavascriptInterface fun postNotification(title: String,body: String,tag: String,owner: String) {
        activity.postNotification(title,body,tag,owner=owner)
    }
    @JavascriptInterface fun beginFileSave(name: String,mime: String,size: Long) = activity.beginFileSave(name,mime,size)
    @JavascriptInterface fun appendFileSave(id: String,chunk: String) = activity.appendFileSave(id,chunk)
    @JavascriptInterface fun completeFileSave(id: String) = activity.completeFileSave(id)
    @JavascriptInterface fun abortFileSave(id: String) { activity.abortFileSave(id) }
    @JavascriptInterface fun postPhotoNotification(title: String,body: String,tag: String,photo: String,owner: String) {
        if (photo.length <= 100000) activity.postNotification(title,body,tag,photo,owner)
    }
}

@Suppress("DEPRECATION")
private class CallSound(private val context: Context, private val audio: AudioManager) {
    private var current = "off"
    val isActive: Boolean get() = current != "off"
    private var track: AudioTrack? = null
    private var outgoingTone = false
    private val routeHandler = Handler(Looper.getMainLooper())
    private val settleRoute = Runnable { if (isActive) applyRoute() }
    // WebView can change audio mode as its microphone/output streams come up.
    // Recheck the requested route during startup, never after hangup.
    fun setRoute(value: String) {
        routeHandler.removeCallbacks(settleRoute)
        if (value == "off") {
            tone("off")
            if (!isActive) return
            current = "off"
            runCatching {
                if (Build.VERSION.SDK_INT >= 31) audio.clearCommunicationDevice()
                else audio.isSpeakerphoneOn = false
            }
            runCatching { audio.mode = AudioManager.MODE_NORMAL }
            return
        }
        current = value
        applyRoute()
        routeHandler.postDelayed(settleRoute, 150L)
        routeHandler.postDelayed(settleRoute, 550L)
    }

    private fun applyRoute() {
        val speaker = current == "speaker"
        val type = if (speaker) AudioDeviceInfo.TYPE_BUILTIN_SPEAKER else AudioDeviceInfo.TYPE_BUILTIN_EARPIECE
        runCatching {
            if (audio.mode != AudioManager.MODE_IN_COMMUNICATION) audio.mode = AudioManager.MODE_IN_COMMUNICATION
            if (Build.VERSION.SDK_INT >= 31) {
                val target = audio.availableCommunicationDevices.firstOrNull { it.type == type }
                if (target != null && audio.communicationDevice?.id != target.id) {
                    audio.setCommunicationDevice(target)
                }
            } else if (audio.isSpeakerphoneOn != speaker) {
                audio.isSpeakerphoneOn = speaker
            }
        }
        if (outgoingTone) track?.let { routeRingback(it, type) }
    }

    // Ringback is a separate AudioTrack, not the WebView's call stream.
    private fun routeRingback(t: AudioTrack, type: Int) {
        runCatching {
            val target = audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS).firstOrNull { it.type == type }
            if (t.preferredDevice?.id != target?.id) t.setPreferredDevice(target)
        }
    }

    fun tone(value: String) {
        track?.let { old -> runCatching { old.stop() }; old.release() }
        track = null
        outgoingTone = false
        if (value == "off" || current == "off") return
        val rate = 16000
        val pcm = runCatching {
            val wave = context.resources.openRawResource(if(value=="out")R.raw.arev_ringback else R.raw.arev_ring).use { it.readBytes() }
            val buffer = java.nio.ByteBuffer.wrap(wave,44,wave.size-44).order(java.nio.ByteOrder.LITTLE_ENDIAN).asShortBuffer()
            ShortArray(buffer.remaining()).also { buffer.get(it) }
        }.getOrNull() ?: return
        try {
            val t = AudioTrack.Builder()
                .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
                .setAudioFormat(AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                    .setChannelMask(AudioFormat.CHANNEL_OUT_MONO).setSampleRate(rate).build())
                .setTransferMode(AudioTrack.MODE_STATIC).setBufferSizeInBytes(pcm.size * 2).build()
            track = t
            outgoingTone = value == "out"
            if (outgoingTone) applyRoute()
            check(t.write(pcm, 0, pcm.size) == pcm.size)
            check(t.setLoopPoints(0, pcm.size, -1) == AudioTrack.SUCCESS)
            t.play()
        } catch (_: Exception) {
            track?.release()
            track = null
            outgoingTone = false
        }
    }
}
