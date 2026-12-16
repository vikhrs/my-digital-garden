package com.arevchat.app

import android.content.ContentValues
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import java.io.File
import java.util.UUID

/** Streams the already decrypted attachment from the trusted WebView to Android storage. */
internal class AttachmentSaver(private val activity: MainActivity) {
    private data class Job(val id: String,val file: File,val mime: String,val name: String,val expected: Long,
            var written: Long = 0,var dispatched: Boolean = false)
    private var current: Job? = null

    @Synchronized fun begin(name: String,mime: String,size: Long): String {
        if (current != null || size !in 0L..100L*1024*1024) return ""
        val file = runCatching { File.createTempFile("arev-save-",".part",activity.cacheDir) }.getOrNull() ?: return ""
        val id = UUID.randomUUID().toString()
        current = Job(id,file,AttachmentNames.mime(mime),AttachmentNames.clean(name),size)
        return id
    }

    @Synchronized fun append(id: String,chunk: String): Boolean {
        val j = current?.takeIf { it.id == id && !it.dispatched } ?: return false
        if(chunk.length !in 1..131072) return false
        return runCatching {
            val raw=Base64.decode(chunk,Base64.NO_WRAP)
            if (raw.size > 98304 || j.written + raw.size > j.expected) return false
            j.file.appendBytes(raw)
            j.written += raw.size
            true
        }.getOrDefault(false)
    }

    @Synchronized fun complete(id: String): Boolean {
        val j = current?.takeIf { it.id == id && !it.dispatched && it.expected == it.written } ?: return false
        j.dispatched=true
        activity.runOnUiThread {
            if (Build.VERSION.SDK_INT >= 29) Thread {
                val resolver=activity.contentResolver
                var created: Uri?=null
                try {
                    created=resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply {
                        put(MediaStore.MediaColumns.DISPLAY_NAME,j.name)
                        put(MediaStore.MediaColumns.MIME_TYPE,j.mime)
                        put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/ArevChat")
                        put(MediaStore.MediaColumns.IS_PENDING,1)
                    }) ?: error("download insert")
                    copyTo(j,created)
                    check(resolver.update(created,ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING,0) },null,null) == 1)
                    finish(j,"Файл скачан")
                } catch (_: Exception) {
                    created?.let { runCatching { resolver.delete(it,null,null) } }
                    activity.runOnUiThread { openDocument(j) }
                }
            }.start() else openDocument(j)
        }
        return true
    }

    private fun openDocument(j: Job) {
        if(activity.isDestroyed || activity.isFinishing || !activity.createDownloadDocument(j.name,j.mime))
            finish(j,"Не удалось сохранить файл")
    }

    @Synchronized fun result(uri: Uri?) {
        val j=current?.takeIf { it.dispatched } ?: return
        if(uri?.scheme!="content") { finish(j,null);return }
        Thread {
            val saved=runCatching { copyTo(j,uri) }.isSuccess
            finish(j,if(saved) "Файл скачан" else "Не удалось сохранить файл")
        }.start()
    }

    private fun copyTo(j: Job,uri: Uri) {
        j.file.inputStream().use { source ->
            val out=activity.contentResolver.openOutputStream(uri,"w") ?: error("download output")
            out.use { check(source.copyTo(it) == j.expected) }
        }
    }

    @Synchronized fun abort(id: String) {
        current?.takeIf { it.id == id && !it.dispatched }?.let { finish(it,null) }
    }
    @Synchronized fun abandon() {
        current?.takeIf { !it.dispatched }?.let { finish(it,null) }
    }

    @Synchronized private fun finish(j: Job,notice: String?) {
        j.file.delete()
        if(current === j) current=null
        if(notice!=null) activity.showSaveResult(notice)
    }
}

internal object AttachmentNames {
    private val forbidden = setOf('/',92.toChar(),':','*','?','"','<','>','|')
    fun clean(value: String): String {
        return value.take(256).filterNot { it.isISOControl() || it in forbidden ||
            it in '\u202a'..'\u202e' || it in '\u2066'..'\u2069' }.trim().trim('.').take(118).ifBlank { "file" }
    }
    fun mime(value: String): String =
        value.takeIf { it.length <= 100 && it.matches(Regex("[A-Za-z0-9.+_-]+/[A-Za-z0-9.+_-]+")) }
            ?: "application/octet-stream"
}
