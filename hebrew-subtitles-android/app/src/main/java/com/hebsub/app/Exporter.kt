package com.hebsub.app

import android.content.ContentValues
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import android.net.Uri
import android.os.Environment
import android.provider.MediaStore
import androidx.annotation.OptIn
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.OverlaySettings
import androidx.media3.common.util.Size
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.BitmapOverlay
import androidx.media3.effect.OverlayEffect
import androidx.media3.effect.StaticOverlaySettings
import androidx.media3.effect.TextureOverlay
import androidx.media3.transformer.Composition
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.ProgressHolder
import androidx.media3.transformer.Transformer
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.io.IOException

/** Draws the cue for each frame at the bottom of the picture. */
@OptIn(UnstableApi::class)
class SubtitleOverlay(private val cues: List<Cue>) : BitmapOverlay() {
    private val blank = Bitmap.createBitmap(2, 2, Bitmap.Config.ARGB_8888)
    private val settings = StaticOverlaySettings.Builder()
        .setOverlayFrameAnchor(0f, -1f)
        .setBackgroundFrameAnchor(0f, -0.9f)
        .build()
    private var video = Size(1280, 720)
    private var shown: Cue? = null
    private var bitmap = blank

    override fun configure(videoSize: Size) {
        super.configure(videoSize)
        video = videoSize
    }

    // The same bitmap is returned while a cue stays on screen, so it is uploaded only once.
    override fun getBitmap(presentationTimeUs: Long): Bitmap {
        val cue = Cues.at(cues, presentationTimeUs / 1000)
        if (cue != shown) {
            shown = cue
            bitmap = if (cue == null) blank else draw(cue.text, video.width, video.height)
        }
        return bitmap
    }

    override fun getOverlaySettings(presentationTimeUs: Long): OverlaySettings = settings

    companion object {
        fun draw(text: String, width: Int, height: Int): Bitmap {
            val lines = text.split("\n")
            val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                typeface = Typeface.DEFAULT_BOLD
                textAlign = Paint.Align.CENTER
                textSize = minOf(width * 0.6f, height.toFloat()) * 0.06f
            }
            val widest = lines.maxOf { paint.measureText(it) }
            if (widest > width * 0.92f) paint.textSize *= width * 0.92f / widest
            val lineH = paint.fontSpacing
            val pad = paint.textSize * 0.3f
            val w = (lines.maxOf { paint.measureText(it) } + 2 * pad).toInt().coerceIn(2, width)
            val h = (lineH * lines.size + 2 * pad).toInt()
            val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
            val c = Canvas(bmp)
            c.drawColor(Color.argb(110, 0, 0, 0))
            lines.forEachIndexed { i, line ->
                val y = pad + lineH * i - paint.fontMetrics.top
                paint.style = Paint.Style.STROKE
                paint.strokeWidth = paint.textSize * 0.14f
                paint.strokeJoin = Paint.Join.ROUND
                paint.color = Color.BLACK
                c.drawText(line, w / 2f, y, paint)
                paint.style = Paint.Style.FILL
                paint.color = Color.WHITE
                c.drawText(line, w / 2f, y, paint)
            }
            return bmp
        }
    }
}

@OptIn(UnstableApi::class)
object Exporter {
    /** Renders the movie with burned-in subtitles and adds it to the phone's Movies folder. */
    suspend fun export(context: Context, project: Project, cues: List<Cue>, progress: (Int) -> Unit): Uri {
        val tmp = File(context.getExternalFilesDir(null) ?: context.filesDir, "export.mp4")
        try {
            withContext(Dispatchers.Main) { render(context, project.uri, cues, tmp, progress) }
            return withContext(Dispatchers.IO) { publish(context, tmp, "${project.name} (English subtitles).mp4") }
        } finally {
            tmp.delete()
        }
    }

    private suspend fun render(context: Context, uri: Uri, cues: List<Cue>, out: File, progress: (Int) -> Unit) = coroutineScope {
        val done = CompletableDeferred<Unit>()
        val overlay = OverlayEffect(listOf<TextureOverlay>(SubtitleOverlay(cues)))
        val item = EditedMediaItem.Builder(MediaItem.fromUri(uri))
            .setEffects(Effects(listOf(), listOf(overlay)))
            .build()
        val composition = Composition.Builder(EditedMediaItemSequence.Builder(item).build())
            .setHdrMode(Composition.HDR_MODE_TONE_MAP_HDR_TO_SDR_USING_OPEN_GL)
            .build()
        val transformer = Transformer.Builder(context)
            .setVideoMimeType(MimeTypes.VIDEO_H264)
            .setAudioMimeType(MimeTypes.AUDIO_AAC)
            .addListener(object : Transformer.Listener {
                override fun onCompleted(composition: Composition, exportResult: ExportResult) {
                    done.complete(Unit)
                }

                override fun onError(composition: Composition, exportResult: ExportResult, exportException: ExportException) {
                    done.completeExceptionally(exportException)
                }
            })
            .build()
        transformer.start(composition, out.path)
        val poll = launch {
            val holder = ProgressHolder()
            while (true) {
                if (transformer.getProgress(holder) == Transformer.PROGRESS_STATE_AVAILABLE) progress(holder.progress)
                delay(500)
            }
        }
        try {
            done.await()
        } finally {
            poll.cancel()
            if (!done.isCompleted) transformer.cancel()
        }
    }

    private fun publish(context: Context, file: File, name: String): Uri {
        val cr = context.contentResolver
        val values = ContentValues().apply {
            put(MediaStore.Video.Media.DISPLAY_NAME, name)
            put(MediaStore.Video.Media.MIME_TYPE, "video/mp4")
            put(MediaStore.Video.Media.RELATIVE_PATH, Environment.DIRECTORY_MOVIES)
            put(MediaStore.Video.Media.IS_PENDING, 1)
        }
        val uri = cr.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values) ?: throw IOException("MediaStore")
        try {
            (cr.openOutputStream(uri) ?: throw IOException("MediaStore")).use { o -> file.inputStream().use { it.copyTo(o) } }
            values.clear()
            values.put(MediaStore.Video.Media.IS_PENDING, 0)
            cr.update(uri, values, null, null)
            return uri
        } catch (e: Exception) {
            cr.delete(uri, null, null)
            throw e
        }
    }
}
