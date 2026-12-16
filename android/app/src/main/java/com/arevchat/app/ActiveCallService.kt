package com.arevchat.app

import android.Manifest.permission.CAMERA
import android.Manifest.permission.RECORD_AUDIO
import android.app.*
import android.content.*
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.net.Uri
import java.lang.ref.WeakReference

/** Process-local foreground protection for a call already started by the visible WebView. */
internal class ActiveCallService : Service() {
    companion object {
        const val OPEN = "arevchat.active-call.open"
        const val HANG_UP = "com.arevchat.app.active-call.hang-up"
        private const val CHANNEL="arevchat.active-call.v1"
        private const val NOTIFICATION=3107
        @Volatile var id: String? = null
            private set
        private var connectedAt=0L
        private var live: ActiveCallService?=null
        private var video=false
        private var host: WeakReference<MainActivity>?=null

        fun start(c: MainActivity,cid: String,hasVideo: Boolean) {
            if(id!=null)return
            id=cid;video=hasVideo;connectedAt=0;host=WeakReference(c)
            try {
                val i=Intent(c,ActiveCallService::class.java).putExtra("cid",cid)
                if(Build.VERSION.SDK_INT>=26)c.startForegroundService(i) else c.startService(i)
            } catch(_: RuntimeException) { if(id==cid){id=null;host=null} }
        }
        fun connected(cid: String) {
            if(id!=cid||connectedAt>0)return
            connectedAt=System.currentTimeMillis()
            live?.refresh()
        }
        fun hangUp(cid:String) {
            if(id!=cid||!PushState.validCid(cid))return
            host?.get()?.hangUpActiveFromNotification(cid)
        }
        fun stop(c:Context,cid:String?=null) {
            if(id==null||(cid!=null&&id!=cid))return
            id=null;connectedAt=0;video=false;host=null
            c.stopService(Intent(c,ActiveCallService::class.java))
        }
    }

    private var started=false
    private var runningId:String?=null

    override fun onBind(intent:Intent?):IBinder?=null
    override fun onStartCommand(intent:Intent?,flags:Int,startId:Int):Int {
        if(id==null||intent?.getStringExtra("cid")!=id||
            checkSelfPermission(RECORD_AUDIO)!=PackageManager.PERMISSION_GRANTED) {
            stopSelf(startId);return START_NOT_STICKY
        }
        live=this;runningId=id
        if(!refresh()){id=null;host=null;stopSelf(startId)}
        return START_NOT_STICKY
    }

    @Suppress("DEPRECATION")
    private fun refresh():Boolean {
        val cid=id ?: return false
        val nm=getSystemService(NotificationManager::class.java)
        if(Build.VERSION.SDK_INT>=26) nm.createNotificationChannel(NotificationChannel(CHANNEL,"Активный звонок ArevChat",NotificationManager.IMPORTANCE_LOW).apply {
            setSound(null,null);enableVibration(false);setShowBadge(false)
        })
        val open=PendingIntent.getActivity(this,3107,Intent(this,MainActivity::class.java).setAction(OPEN)
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val b=if(Build.VERSION.SDK_INT>=26)Notification.Builder(this,CHANNEL) else Notification.Builder(this).setPriority(Notification.PRIORITY_LOW)
        b.setSmallIcon(R.drawable.notification_icon).setContentTitle(if(video)"Видеозвонок ArevChat" else "Звонок ArevChat")
            .setContentText(if(connectedAt>0) "Нажми, чтобы вернуться к звонку" else "Подключение…")
            .setVisibility(Notification.VISIBILITY_PRIVATE).setCategory(Notification.CATEGORY_CALL)
            .setContentIntent(open).setOngoing(true).setOnlyAlertOnce(true)
            .setWhen(if(connectedAt>0)connectedAt else System.currentTimeMillis())
            .setShowWhen(connectedAt>0).setUsesChronometer(connectedAt>0)
        if(Build.VERSION.SDK_INT>=31)b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE)
        val n=b.build()
        if(Build.VERSION.SDK_INT>=31 && !video && connectedAt>0){
            val posted=runCatching {
                val end=Intent(this,ActiveAudioHangUp::class.java).setAction(HANG_UP)
                    .setData(Uri.Builder().scheme("arevchat").authority("active-audio").appendPath(cid).build())
                    .putExtra("cid",cid)
                val hangUp=PendingIntent.getBroadcast(this,3108,end,PendingIntent.FLAG_IMMUTABLE)
                // Android may use CallStyle for a native ongoing-call chip; it owns the status bar.
                val caller=Person.Builder().setName("ArevChat").setImportant(true).build()
                val styled=Notification.Builder.recoverBuilder(this,n.clone())
                    .setStyle(Notification.CallStyle.forOngoingCall(caller,hangUp)).setColor(0xff128348.toInt()).build()
                if(started && runCatching { nm.notify(NOTIFICATION,styled) }.isSuccess) true
                else {
                    startForeground(NOTIFICATION,styled,ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
                    started=true
                    true
                }
            }.getOrDefault(false)
            if(posted)return true
            // The haptic, routing and microphone service must not depend on CallStyle support.
        }
        if(started)return runCatching { nm.notify(NOTIFICATION,n) }.isSuccess
        if(Build.VERSION.SDK_INT>=30){
            var mask=ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
            if(video&&checkSelfPermission(CAMERA)==PackageManager.PERMISSION_GRANTED)mask=mask or ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA
            if(runCatching { startForeground(NOTIFICATION,n,mask) }.isSuccess){started=true;return true}
            // Some devices allow the microphone but restrict continuing the camera.
            started=mask!=ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE &&
                runCatching { startForeground(NOTIFICATION,n,ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE) }.isSuccess
            return started
        }
        started=runCatching { startForeground(NOTIFICATION,n) }.isSuccess
        return started
    }
    override fun onDestroy() { if(live===this){live=null;if(id==runningId){id=null;host=null}};super.onDestroy() }
}

/** Receives only explicit, immutable intents for the call named in the notification. */
class ActiveAudioHangUp : BroadcastReceiver() {
    override fun onReceive(context:Context,intent:Intent) {
        if(intent.action!=ActiveCallService.HANG_UP)return
        val cid=intent.getStringExtra("cid") ?: return
        val data=intent.data ?: return
        if(data.scheme!="arevchat"||data.authority!="active-audio"||data.lastPathSegment!=cid)return
        ActiveCallService.hangUp(cid)
    }
}
