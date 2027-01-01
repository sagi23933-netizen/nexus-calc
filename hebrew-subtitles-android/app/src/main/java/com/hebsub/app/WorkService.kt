package com.hebsub.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.IBinder
import android.os.PowerManager
import android.util.Log
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

enum class Phase { IDLE, DOWNLOADING, LOADING, TRANSLATING, EXPORTING }

data class WorkState(
    val phase: Phase = Phase.IDLE,
    val fraction: Float = 0f,
    val cues: List<Cue> = emptyList(),
    val doneMs: Long = 0,
    val message: String? = null,
)

/** Runs the download, translation and export so that they continue with the screen off. */
class WorkService : Service() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private var job: Job? = null
    private var notified = 0L

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent == null) { stopSelf(); return START_NOT_STICKY }
        if (intent.action == STOP) {
            job?.cancel()
            if (job == null) stopSelf()
            return START_NOT_STICKY
        }
        startForeground(1, notification("מתחיל…", 0), ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
        if (job?.isActive == true) return START_NOT_STICKY
        val export = intent.action == EXPORT
        val lock = getSystemService(PowerManager::class.java)
            .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "hebsub:work").apply { acquire(24 * 3600 * 1000L) }
        job = scope.launch {
            var message: String? = null
            try {
                val project = Project(this@WorkService, intent.data!!)
                message = if (export) export(project) else translate(project)
            } catch (e: CancellationException) {
                message = "נעצר."
            } catch (e: NoAudioException) {
                message = "לא נמצא פס קול בסרט הזה."
            } catch (e: Throwable) {
                Log.e("HebSub", "work failed", e)
                message = when {
                    e is OutOfMemoryError -> "אין מספיק זיכרון פנוי במכשיר."
                    state.value.phase == Phase.DOWNLOADING -> "ההורדה נכשלה. בדקו את החיבור לאינטרנט ואת המקום הפנוי ונסו שוב."
                    export -> "שמירת הסרט נכשלה: ${e.message}"
                    else -> "התרגום נכשל: ${e.message}"
                }
            } finally {
                state.value = state.value.copy(phase = Phase.IDLE, message = message)
                lock.release()
                stopForeground(STOP_FOREGROUND_REMOVE)
                stopSelf()
            }
        }
        return START_NOT_STICKY
    }

    private suspend fun translate(project: Project): String = withContext(Dispatchers.Default) {
        val scope = this
        val dir = modelDir(this@WorkService)
        val cancelled = { !scope.isActive }
        if (!Models.ready(dir)) {
            update(Phase.DOWNLOADING, 0f)
            Models.download(dir, cancelled) { update(Phase.DOWNLOADING, it.toFloat() / Models.totalBytes) }
            if (cancelled()) throw CancellationException()
        }
        update(Phase.LOADING, 0f)
        val vad = File(filesDir, "silero_vad.onnx")
        assets.open("silero_vad.onnx").use { i -> vad.outputStream().use { i.copyTo(it) } }
        val duration = MediaMetadataRetriever().use {
            it.setDataSource(this@WorkService, project.uri)
            it.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0
        }.coerceAtLeast(1)

        val from = project.doneMs()
        if (from == Project.DONE) return@withContext "התרגום מוכן."
        val cues = project.cues().toMutableList()
        var heardMs = from
        val pipeline = SpeechPipeline(dir, vad, threads()) { fresh, doneMs ->
            // After resuming, the first segment can overlap what was already translated.
            cues += fresh.filter { it.startMs >= from - 50 }
            heardMs = doneMs
            project.save(Cues.polish(cues), doneMs)
            state.value = state.value.copy(cues = Cues.polish(cues), doneMs = doneMs)
        }
        pipeline.use { p ->
            update(Phase.TRANSLATING, from.toFloat() / duration)
            var base = 0L
            var samples = 0L
            AudioReader.read(this@WorkService, project.uri, from, cancelled, { base = it; p.startAt(it) }) {
                p.accept(it)
                samples += it.size
                val at = maxOf(heardMs, base + samples / 16 - 12000)
                state.value = state.value.copy(doneMs = at)
                update(Phase.TRANSLATING, (base + samples / 16).toFloat() / duration)
            }
            if (cancelled()) throw CancellationException()
            p.finish()
        }
        val final = Cues.polish(cues)
        project.save(final, Project.DONE)
        state.value = state.value.copy(cues = final, doneMs = Project.DONE)
        if (final.isEmpty()) "לא זוהה דיבור בסרט." else "התרגום מוכן."
    }

    private suspend fun export(project: Project): String {
        update(Phase.EXPORTING, 0f)
        Exporter.export(this, project, project.cues()) { update(Phase.EXPORTING, it / 100f) }
        return "הסרט עם הכתוביות נשמר בתיקיית Movies ובגלריה."
    }

    private fun threads() = (Runtime.getRuntime().availableProcessors() / 2).coerceIn(2, 4)

    private fun update(phase: Phase, fraction: Float) {
        val f = fraction.coerceIn(0f, 1f)
        state.value = state.value.copy(phase = phase, fraction = f, message = null)
        val now = System.currentTimeMillis()
        if (now - notified > 1000) {
            notified = now
            getSystemService(NotificationManager::class.java).notify(1, notification(label(phase, f), (f * 1000).toInt()))
        }
    }

    private fun notification(text: String, progress: Int): Notification {
        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel("work", "התקדמות", NotificationManager.IMPORTANCE_LOW))
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        return Notification.Builder(this, "work")
            .setSmallIcon(R.drawable.ic_stat)
            .setContentTitle(getString(R.string.app_name))
            .setContentText(text)
            .setProgress(1000, progress, false)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(open)
            .build()
    }

    override fun onDestroy() {
        scope.cancel()
        super.onDestroy()
    }

    companion object {
        private const val STOP = "stop"
        private const val EXPORT = "export"
        val state = MutableStateFlow(WorkState())

        fun modelDir(context: Context) = File(context.filesDir, "models")

        fun label(phase: Phase, f: Float): String {
            val pct = "${(f * 100).toInt()}%"
            return when (phase) {
                Phase.DOWNLOADING -> "מוריד את מודל התרגום (פעם אחת בלבד) · $pct"
                Phase.LOADING -> "טוען את מודל התרגום…"
                Phase.TRANSLATING -> "מתרגם · $pct"
                Phase.EXPORTING -> "שומר את הסרט עם הכתוביות · $pct"
                Phase.IDLE -> ""
            }
        }

        fun translate(c: Context, uri: Uri) = send(c, null, uri)
        fun export(c: Context, uri: Uri) = send(c, EXPORT, uri)
        fun stop(c: Context) { c.startService(Intent(c, WorkService::class.java).setAction(STOP)) }

        private fun send(c: Context, action: String?, uri: Uri) {
            c.startForegroundService(
                Intent(c, WorkService::class.java).setAction(action).setData(uri)
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION),
            )
        }
    }
}
