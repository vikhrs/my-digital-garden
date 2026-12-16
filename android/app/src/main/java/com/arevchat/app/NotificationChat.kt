package com.arevchat.app

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import org.json.JSONObject
import java.util.UUID

/** An opaque, expiring receipt links a notification to the same signed-in account. */
internal object NotificationChat {
    const val OPEN = "com.arevchat.app.OPEN_NOTIFIED_CHAT"
    private const val EXTRA = "arev_notice"
    private const val TTL = 7L * 24 * 60 * 60 * 1000
    private val user = Regex("[A-Za-z0-9_-]{1,64}")
    private val id = Regex("[0-9a-f-]{36}")
    private fun prefs(c: Context) = c.getSharedPreferences("arev-notice-links",Context.MODE_PRIVATE)

    @Synchronized fun open(c: Context,sender: String?,topic: String? = null,owner: String? = null): PendingIntent {
        val intent=Intent(c,MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        if(sender!=null && user.matches(sender) &&
            (topic?.let(PushState::validTopic)==true || owner?.let(user::matches)==true)) {
            val p=prefs(c)
            val now=System.currentTimeMillis()
            val edit=p.edit()
            val stale=p.all.mapNotNull { (k,v) ->
                val t=runCatching { JSONObject(v as String).optLong("expires") }.getOrDefault(0)
                if (t <= now) { edit.remove(k);null } else k to t
            }.sortedBy { it.second }
            stale.take((stale.size-95).coerceAtLeast(0)).forEach { edit.remove(it.first) }
            val nonce=UUID.randomUUID().toString()
            val route=JSONObject().put("id",nonce).put("sender",sender).put("topic",topic.orEmpty())
                .put("owner",owner.orEmpty()).put("expires",now+TTL)
            edit.putString(nonce,route.toString()).apply()
            intent.setAction(OPEN).setData(Uri.Builder().scheme("arevchat-push").authority("message").appendPath(nonce).build())
                .putExtra(EXTRA,nonce)
        }
        return PendingIntent.getActivity(c,0,intent,PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }

    fun read(c: Context,intent: Intent?): String {
        if(intent?.action!=OPEN) return ""
        val nonce=intent.getStringExtra(EXTRA)?.takeIf(id::matches) ?: return ""
        if(intent.data?.scheme!="arevchat-push" || intent.data?.authority!="message" || intent.data?.lastPathSegment!=nonce) return ""
        val route=runCatching { JSONObject(prefs(c).getString(nonce,null) ?: return "") }.getOrNull() ?: return ""
        return route.takeIf { it.optLong("expires")>System.currentTimeMillis() }?.toString().orEmpty()
    }

    fun consume(c: Context,intent: Intent?,nonce: String) {
        if(intent?.getStringExtra(EXTRA)==nonce && id.matches(nonce)) prefs(c).edit().remove(nonce).apply()
    }
}
