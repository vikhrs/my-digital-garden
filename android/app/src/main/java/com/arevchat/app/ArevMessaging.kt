package com.arevchat.app

import android.Manifest.permission.POST_NOTIFICATIONS
import android.app.*
import android.content.*
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import android.graphics.drawable.Icon
import java.net.HttpURLConnection
import java.net.URL
import android.media.AudioAttributes
import android.net.Uri
import android.os.*
import android.view.WindowManager
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import org.json.JSONObject

internal object PushState {
    const val CALLS = "arevchat-incoming-v3"
    const val MESSAGES = "arevchat-messages-v2"
    const val MISSED = "arevchat-missed-v1"
    private const val CALL_RESULTS = "arevchat-call-results-v1"
    private const val DOWNLOADS = "arevchat-downloads-v1"
    private const val REPLY_URL = "https://sokswjqgtrovluexsokq.supabase.co/functions/v1/push-fcm-new"
    private const val API_KEY = "sb_publishable_PXC8Ut0sF3xDD5Kw3XHj5A__LVt4L8W"
    @Volatile var onDeclined: ((String) -> Unit)? = null
    @Volatile var onIncoming: (() -> Unit)? = null
    @Volatile var onMessage: (() -> Unit)? = null
    const val ANSWER = "com.arevchat.app.ANSWER_PUSH"
    const val EXTRA = "arev_cid"
    private const val TIMEOUT_MS = 45_000L
    private val idPattern = Regex("[A-Za-z0-9._:-]{1,100}")
    @Volatile var mainVisible = false

    fun prefs(c: Context) = c.getSharedPreferences("arev-fcm", Context.MODE_PRIVATE)
    fun inForeground(c: Context): Boolean = mainVisible
        && c.getSystemService(PowerManager::class.java).isInteractive
        && !c.getSystemService(KeyguardManager::class.java).isKeyguardLocked
    fun validCid(cid: String?) = cid != null && idPattern.matches(cid)
    fun messageTag(from: String?, id: String?): String? =
        if (from != null && Regex("[-_A-Za-z0-9]{1,64}").matches(from) && validCid(id)) "arevchat:msg:$from:$id" else null
    fun validTopic(topic: String) = Regex("pfn_[0-9a-f]{32}").matches(topic)
    fun icon(c: Context) = BitmapFactory.decodeResource(c.resources,R.drawable.arevchat_icon,
        BitmapFactory.Options().apply { inSampleSize = 8 })
    fun ringtone(c: Context): Uri = Uri.parse("android.resource://${c.packageName}/raw/arev_ring")
    fun messageTone(c: Context): Uri = Uri.parse("android.resource://${c.packageName}/raw/arev_message")
    fun noticeAudio() = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION).build()
    fun ringAudio() = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).build()
    fun name(nick: String?, from: String? = null) =
        nick.orEmpty().filterNot(Char::isISOControl).trim().take(80).ifBlank {
            from.orEmpty().filterNot(Char::isISOControl).trim().take(64).ifBlank { "ArevChat" }
        }
    fun channel(c: Context) {
        if (Build.VERSION.SDK_INT < 26) return
        val mgr = c.getSystemService(NotificationManager::class.java)
        mgr.createNotificationChannel(NotificationChannel(CALLS, "Входящие звонки · ArevChat", NotificationManager.IMPORTANCE_HIGH).apply {
            setSound(ringtone(c), ringAudio())
            enableVibration(true)
            lockscreenVisibility = Notification.VISIBILITY_PRIVATE
        })
        // Recreate with the existing ID so a user's previous mute setting stays in force.
        mgr.createNotificationChannel(NotificationChannel(MESSAGES, "Сообщения ArevChat", NotificationManager.IMPORTANCE_DEFAULT).apply {
            setSound(messageTone(c), noticeAudio())
        })
        mgr.createNotificationChannel(NotificationChannel(MISSED, "Пропущенные звонки ArevChat", NotificationManager.IMPORTANCE_DEFAULT).apply {
            setSound(messageTone(c), noticeAudio())
        })
        mgr.createNotificationChannel(NotificationChannel(CALL_RESULTS,"Завершение звонка",NotificationManager.IMPORTANCE_LOW))
        mgr.createNotificationChannel(NotificationChannel(DOWNLOADS,"Загрузки",NotificationManager.IMPORTANCE_LOW))
    }
    fun terminal(c: Context, cid: String): String? {
        if (!validCid(cid)) return null
        val entry = prefs(c).getString("terminal:$cid", null)?.split(":", limit = 2) ?: return null
        return entry.getOrNull(1)?.takeIf { (entry[0].toLongOrNull() ?: 0) > System.currentTimeMillis() }
    }
    private fun mark(c: Context, cid: String, kind: String) {
        val p = prefs(c)
        val edit = p.edit()
        p.all.keys.filter { it.startsWith("terminal:") && terminal(c,it.removePrefix("terminal:")) == null }.forEach { edit.remove(it) }
        edit.putString("terminal:$cid", "${System.currentTimeMillis() + 600_000}:$kind").apply()
    }
    @Synchronized fun presented(c: Context, cid: String) {
        if (!validCid(cid)) return
        val call = current(c, cid) ?: return
        prefs(c).edit().putString("call:$cid",call.put("presented",true).put("notified",false).toString()).apply()
        cancelNotification(c,cid)
    }
    fun current(c: Context, cid: String?): JSONObject? {
        if (!validCid(cid)) return null
        return runCatching { JSONObject(prefs(c).getString("call:$cid", null) ?: return null) }.getOrNull()
            ?.takeIf { it.optLong("expires") > System.currentTimeMillis() &&
                it.optString("to") == prefs(c).getString("topic", null) }
    }
    fun store(c: Context, data: Map<String, String>, id: String, expires: Long, nativePush: Boolean) {
        val p = prefs(c)
        val edit = p.edit()
        p.all.keys.filter { it.startsWith("call:") && current(c, it.removePrefix("call:")) == null }
            .forEach { edit.remove(it) }
        edit.putString("call:$id", JSONObject().put("cid", id)
            .put("to", data["to"]).put("expires", expires).put("action", "")
            .put("nick", name(data["nick"],data["from"])).put("from",data["from"].orEmpty()).put("video", data["video"] == "1" || data["video"] == "true")
            .put("reply",data["reply"].orEmpty().take(1200)).put("nativePush",nativePush)
            .toString()).apply()
    }
    @Synchronized fun showDispatchedCall(c: Context, data: Map<String, String>, id: String, expires: Long, nativePush: Boolean = false): Boolean {
        if (terminal(c,id) != null) return false
        val existing = current(c,id)
        if (existing != null) {
            val reply = data["reply"].orEmpty()
            val patchReply=reply.isNotEmpty() && existing.optString("reply").isEmpty()
            val sender=data["from"].orEmpty()
            val patchSender=sender.isNotEmpty() && existing.optString("from").isEmpty()
            if(patchReply || patchSender || (nativePush && !existing.optBoolean("nativePush"))) {
                if(nativePush)existing.put("nativePush",true)
                if(patchReply)existing.put("reply",reply.take(1200))
                if(patchSender)existing.put("from",sender.take(64))
                prefs(c).edit().putString("call:$id",existing.toString()).apply()
            }
            if (!inForeground(c)) postStoredCall(c,id)
            return true
        }
        if (expires <= System.currentTimeMillis()) return false
        store(c, data, id, expires, nativePush)
        if (!inForeground(c)) postStoredCall(c,id) else onIncoming?.invoke()
        return true
    }
    private fun postStoredCall(c: Context,cid: String): Boolean {
        val call = current(c,cid) ?: return false
        if(terminal(c,cid) != null || call.optBoolean("notified") || !canPostCall(c)) return false
        val data = mapOf("nick" to call.optString("nick"),"from" to call.optString("from"),
            "video" to if(call.optBoolean("video")) "1" else "0")
        if(!showCall(c,data,cid,call.optLong("expires")-System.currentTimeMillis()))return false
        val p=prefs(c)
        val edit=p.edit().putString("call:$cid",call.put("notified",true).toString())
        if(call.optBoolean("nativePush"))edit.putString("push_call_seen",call.optString("to"))
        edit.apply()
        return true
    }
    @Synchronized fun handoff(c: Context): Boolean {
        var posted=false
        prefs(c).all.keys.filter { it.startsWith("call:") }.forEach { key ->
            if(postStoredCall(c,key.removePrefix("call:"))) posted=true
        }
        return posted
    }
    @Synchronized fun decision(c: Context, cid: String, decision: String): Boolean {
        val call = current(c, cid) ?: return false
        if (call.optString("action").isNotEmpty()) return false
        prefs(c).edit().putString("call:$cid", call.put("action", decision).toString()).apply()
        mark(c,cid,decision)
        cancelNotification(c, cid)
        if(decision=="decline") declinedNotice(c,cid,call.optString("from"),call.optString("nick"),call.optString("to"))
        return true
    }
    fun cancelNotification(c: Context, cid: String) {
        c.getSystemService(NotificationManager::class.java).cancel("arev-call:$cid", 5)
    }
    @Synchronized fun finish(c: Context, cid: String, kind: String = "done") {
        if (!validCid(cid)) return
        if(terminal(c,cid) == null) mark(c,cid,kind)
        prefs(c).edit().remove("call:$cid").apply()
        cancelNotification(c, cid)
    }
    @Synchronized fun missed(c: Context, data: Map<String,String>, cid: String) {
        if (!validCid(cid)) return
        val before = terminal(c,cid)
        if (before in setOf("answer","decline","missed")) {
            cancelNotification(c,cid)
            return
        }
        finish(c,cid,"missed")
        mark(c,cid,"missed")
        if (!canPost(c)) return
        val text = if (data["video"] in setOf("1","true")) "Пропущенный видеозвонок" else "Пропущенный звонок"
        showMessage(c,cid,"$text · ${name(data["nick"],data["from"])}",MISSED,sender=data["from"],topic=data["to"])
    }
    @Synchronized fun declinedNotice(c: Context,cid: String,from: String,nick: String,topic: String?) {
        if(!validCid(cid))return
        val now=System.currentTimeMillis()
        val p=prefs(c)
        val edit=p.edit()
        p.all.keys.filter { it.startsWith("declined-notice:") && now-p.getLong(it,0)>600_000L }
            .forEach { edit.remove(it) }
        val key="declined-notice:$cid"
        if(p.getLong(key,0)>0 && now-p.getLong(key,0)<600_000L)return
        edit.putLong(key,now).apply()
        if(terminal(c,cid)==null)mark(c,cid,"decline")
        val n=name(nick,from)
        showMessage(c,cid,"Входящий вызов отклонён · $n",CALL_RESULTS,sender=from,topic=topic)
    }

    fun downloaded(c: Context) {
        if(!canPost(c))return
        channel(c)
        val builder=if(Build.VERSION.SDK_INT>=26)Notification.Builder(c,DOWNLOADS) else
            @Suppress("DEPRECATION") Notification.Builder(c).setPriority(Notification.PRIORITY_LOW)
        val notice=builder.setSmallIcon(R.drawable.notification_icon).setContentTitle("Файл скачан")
            .setContentIntent(NotificationChat.open(c,null)).setOnlyAlertOnce(true).setAutoCancel(true)
            .setVisibility(Notification.VISIBILITY_PRIVATE).build()
        c.getSystemService(NotificationManager::class.java).notify("arevchat-download",8,notice)
    }

    private val declineInFlight = java.util.concurrent.ConcurrentHashMap.newKeySet<String>()
    @Synchronized fun rememberLocalDecline(c: Context, cid: String): String {
        if (!validCid(cid)) return ""
        val ticket = current(c,cid)?.optString("reply").orEmpty()
        if (terminal(c,cid) == null) mark(c,cid,"decline")
        return if (terminal(c,cid)=="decline") ticket else ""
    }
    fun sendDecline(ticket: String): Boolean {
        if (ticket.isBlank() || ticket.length > 1200 || !declineInFlight.add(ticket)) return false
        try {
            for (attempt in 0..2) {
                val status = runCatching {
                    (URL(REPLY_URL).openConnection() as HttpURLConnection).run {
                        try {
                            requestMethod = "POST"
                            setRequestProperty("apikey", API_KEY)
                            setRequestProperty("Content-Type","application/json")
                            connectTimeout = 950
                            readTimeout = 1250
                            instanceFollowRedirects = false
                            doOutput = true
                            outputStream.use { it.write(JSONObject().put("action","decline").put("ticket",ticket).toString().toByteArray()) }
                            val code=responseCode
                            if (code in 200..299) inputStream.close() else errorStream?.close()
                            code
                        } finally { disconnect() }
                    }
                }.getOrDefault(0)
                if (status in 200..299) return true
                if (status in 400..499 && status!=408 && status!=429) return false
                if (attempt<2) try { Thread.sleep(if(attempt==0)200L else 500L) }
                    catch (_: InterruptedException) { Thread.currentThread().interrupt(); return false }
            }
        } finally { declineInFlight.remove(ticket) }
        return false
    }
    fun decisions(c: Context) = prefs(c).all.keys.filter { it.startsWith("call:") }
        .mapNotNull { current(c, it.removePrefix("call:")) }
        .filter { it.optString("action") in setOf("answer", "decline") }

    fun canPost(c: Context): Boolean {
        if (Build.VERSION.SDK_INT >= 33 && c.checkSelfPermission(POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return false
        return Build.VERSION.SDK_INT < 24 || c.getSystemService(NotificationManager::class.java).areNotificationsEnabled()
    }
    fun canPostCall(c: Context): Boolean {
        if(!canPost(c))return false
        if(Build.VERSION.SDK_INT<26)return true
        channel(c)
        return c.getSystemService(NotificationManager::class.java).getNotificationChannel(CALLS)
            ?.importance != NotificationManager.IMPORTANCE_NONE
    }
    private fun callIntent(c: Context, cid: String, action: String) = Intent(c, IncomingCallActivity::class.java)
        .setAction(action).setData(Uri.Builder().scheme("arevchat-push").authority("call").appendPath(cid).build())
        .putExtra(EXTRA, cid)

    @Suppress("DEPRECATION")
    fun showCall(c: Context, data: Map<String, String>, cid: String, remaining: Long): Boolean {
        if (remaining <= 0 || !canPostCall(c)) return false
        val mgr = c.getSystemService(NotificationManager::class.java)
        val ring = ringtone(c)
        val audio = ringAudio()
        channel(c)
        val flags = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        val screen = PendingIntent.getActivity(c, 0, callIntent(c, cid, "arev.show"), flags)
        val accept = PendingIntent.getActivity(c, 1, callIntent(c, cid, "arev.answer"), flags)
        val rejectIntent = Intent(c, DeclineCallReceiver::class.java)
            .setData(Uri.Builder().scheme("arevchat-push").authority("decline").appendPath(cid).build())
            .putExtra(EXTRA, cid)
        val reject = PendingIntent.getBroadcast(c, 2, rejectIntent, flags)
        val name = name(data["nick"],data["from"])
        val builder = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(c, CALLS) else
            Notification.Builder(c).setPriority(Notification.PRIORITY_MAX).setSound(ring, audio)
        builder.setSmallIcon(R.drawable.notification_icon).setLargeIcon(icon(c)).setContentTitle(name)
            .setContentText(if (data["video"] == "1" || data["video"] == "true") "Входящий видеозвонок" else "Входящий аудиозвонок")
            .setCategory(Notification.CATEGORY_CALL).setVisibility(Notification.VISIBILITY_PRIVATE)
            .setContentIntent(screen).setDeleteIntent(reject).setOngoing(true)
        if (Build.VERSION.SDK_INT >= 26) {
            builder.setTimeoutAfter(remaining)
            // Redacted lock-screen alert. Keep the name and actions private;
            // the system still honors per-device notification/privacy settings.
            builder.setPublicVersion(Notification.Builder(c,CALLS)
                .setSmallIcon(R.drawable.notification_icon).setContentTitle("ArevChat")
                .setContentText("Входящий звонок").setCategory(Notification.CATEGORY_CALL)
                .setVisibility(Notification.VISIBILITY_PUBLIC).build())
        }
        // Keep the system's heads-up fallback, without a direct activity start.
        builder.setFullScreenIntent(screen, true)
        if (Build.VERSION.SDK_INT >= 31) {
            builder.setStyle(Notification.CallStyle.forIncomingCall(Person.Builder().setName(name).setIcon(Icon.createWithBitmap(icon(c))).setImportant(true).build(), reject, accept)
                .setAnswerButtonColorHint(android.graphics.Color.rgb(24,184,113))
                .setDeclineButtonColorHint(android.graphics.Color.rgb(235,65,90)))
        } else {
            builder.addAction(Notification.Action.Builder(android.R.drawable.ic_menu_close_clear_cancel, "Отклонить", reject).build())
            builder.addAction(Notification.Action.Builder(android.R.drawable.sym_action_call, "Ответить", accept).build())
        }
        val notification = builder.build().apply { this.flags = this.flags or Notification.FLAG_INSISTENT }
        if(!runCatching { mgr.notify("arev-call:$cid", 5, notification) }.isSuccess)return false
        if (Build.VERSION.SDK_INT < 26) {
            // No persistent WebView/service: AlarmManager removes an expired ringing notification.
            val expiry = Intent(c, DeclineCallReceiver::class.java)
                .setData(Uri.Builder().scheme("arevchat-push").authority("expire").appendPath(cid).build())
                .putExtra(EXTRA, cid)
            val operation = PendingIntent.getBroadcast(c, 3, expiry, flags)
            c.getSystemService(AlarmManager::class.java)
                .setExact(AlarmManager.ELAPSED_REALTIME_WAKEUP, SystemClock.elapsedRealtime() + remaining, operation)
        }
        return true
    }

    @Suppress("DEPRECATION")
    fun showMessage(c: Context, key: String, body: String = "Новое сообщение", group: String = MESSAGES, stableTag: String? = null,sender: String? = null,topic: String? = null) {
        if (!canPost(c)) return
        val mgr = c.getSystemService(NotificationManager::class.java)
        val builder = if (Build.VERSION.SDK_INT >= 26) {
            channel(c)
            Notification.Builder(c, group)
        } else Notification.Builder(c).setSound(messageTone(c),noticeAudio()).setDefaults(Notification.DEFAULT_VIBRATE)
        val open = NotificationChat.open(c,sender,topic)
        if(stableTag != null && mgr.activeNotifications.any { it.tag == stableTag && it.id == 6 }) return
        mgr.notify(stableTag ?: (group + ":" + key.take(100)), 6,
            builder.setSmallIcon(R.drawable.notification_icon).setContentTitle("ArevChat")
                .setContentText(body).setContentIntent(open).setAutoCancel(true).setOnlyAlertOnce(true)
                .setCategory(Notification.CATEGORY_MESSAGE).setVisibility(Notification.VISIBILITY_PRIVATE).build())
    }
    fun remaining(sent: Long, now: Long = System.currentTimeMillis()): Long {
        if(sent<=0 || sent>now+120_000L)return 0L
        val age=(now-sent).coerceAtLeast(0L)
        return (TIMEOUT_MS-age).coerceAtLeast(0L)
    }
}

class ArevMessaging : FirebaseMessagingService() {
    override fun onNewToken(token: String) {
        PushState.prefs(this).edit().remove("registration").remove("push_call_seen").apply()
    }

    override fun onMessageReceived(message: RemoteMessage) {
        val data = message.data
        val recipient = data["to"] ?: return
        if (!PushState.validTopic(recipient) || recipient != PushState.prefs(this).getString("topic", null)) return
        val cid = data["cid"]
        if (data["type"] == "msg" || data["type"] == "call") {
            PushState.prefs(this).edit().putString("push_seen", recipient).apply()
        }
        when (data["type"]) {
            "msg" -> if (!PushState.inForeground(this)) {
                PushState.showMessage(this,message.messageId ?: System.currentTimeMillis().toString(),
                    stableTag=PushState.messageTag(data["from"],cid),sender=data["from"],topic=recipient)
                PushState.onMessage?.invoke()
            }
            "call" -> {
                if (!PushState.validCid(cid)) return
                val id = cid ?: return
                // Prefer the provider send time. An adjusted phone clock must
                // not turn a fresh provider event into a dropped call.
                val sent = message.sentTime.takeIf { it > 0L } ?: data["ts"]?.toLongOrNull() ?: return
                val now=System.currentTimeMillis()
                val remaining = PushState.remaining(sent, now)
                if (remaining <= 0) return
                // The user may decline a relay offer before FCM supplies its
                // signed response ticket. Retry delivery without reopening it.
                if (PushState.terminal(this,id)=="decline") {
                    PushState.sendDecline(data["reply"].orEmpty())
                    return
                }
                PushState.showDispatchedCall(this, data, id, now + remaining, nativePush = true)
            }
            "end", "cancel" -> if (cid != null) PushState.finish(this,cid,"cancel")
            "missed" -> if (cid != null) PushState.missed(this,data,cid)
            "declined" -> if (cid != null && PushState.validCid(cid)) {
                PushState.finish(this,cid,"remote-decline")
                PushState.onDeclined?.invoke(cid)
            }
        }
    }
}

class DeclineCallReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val cid = intent.getStringExtra(PushState.EXTRA) ?: return
        if (intent.data?.authority == "expire") {
            PushState.cancelNotification(context,cid)
            return
        }
        val ticket = PushState.current(context,cid)?.optString("reply").orEmpty()
        if (!PushState.decision(context,cid,"decline")) return
        // If a web view is alive, let it send the regular signaling event too.
        PushState.onIncoming?.invoke()
        if (ticket.isBlank()) return
        val pending = goAsync()
        Thread { try { runCatching { PushState.sendDecline(ticket) } } finally { pending.finish() } }.start()
    }
}

class IncomingCallActivity : Activity() {
    private val handler = Handler(Looper.getMainLooper())
    private var answering = false
    override fun onCreate(savedInstanceState: Bundle?) { super.onCreate(savedInstanceState); showCall() }
    override fun onNewIntent(intent: Intent) { super.onNewIntent(intent); setIntent(intent); showCall() }
    override fun onDestroy() { handler.removeCallbacksAndMessages(null); super.onDestroy() }

    private fun showCall() {
        handler.removeCallbacksAndMessages(null)
        val cid = intent.getStringExtra(PushState.EXTRA) ?: return finish()
        val call = PushState.current(this, cid) ?: return finish()
        if (call.optString("action").isNotEmpty()) return finish()
        if (Build.VERSION.SDK_INT >= 27) { setShowWhenLocked(true); setTurnScreenOn(true) }
        else @Suppress("DEPRECATION") window.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON)
        fun answer() {
            if (answering) return
            answering = true
            fun start() {
                if (!PushState.decision(this, cid, "answer")) { finish(); return }
                startActivity(Intent(this, MainActivity::class.java).setAction(PushState.ANSWER)
                    .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP).putExtra(PushState.EXTRA, cid))
                finish()
            }
            val keyguard = getSystemService(KeyguardManager::class.java)
            if (Build.VERSION.SDK_INT >= 26 && keyguard.isKeyguardLocked) keyguard.requestDismissKeyguard(this,
                object : KeyguardManager.KeyguardDismissCallback() {
                    override fun onDismissSucceeded() { start() }
                    override fun onDismissCancelled() { answering = false }
                    override fun onDismissError() { answering = false }
                })
            else start()
        }
        setContentView(IncomingCallScreen(this).view(call,::answer) {
            sendBroadcast(Intent(this,DeclineCallReceiver::class.java).putExtra(PushState.EXTRA,cid))
            finish()
        })
        val status = object : Runnable {
            override fun run() {
                val status = PushState.current(this@IncomingCallActivity, cid)
                if (status == null || status.optString("action").isNotEmpty()) finish()
                else handler.postDelayed(this, 750)
            }
        }
        handler.post(status)
        if (intent.action == "arev.answer") answer()
    }
}
