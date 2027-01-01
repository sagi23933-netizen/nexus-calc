package com.hebsub.app

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import java.io.File
import java.security.MessageDigest

/** A movie with its subtitles so far, saved so that translation continues after an interruption. */
class Project(context: Context, val uri: Uri) {
    val name: String
    private val dir: File
    val srt: File
    private val state: File

    init {
        var n = "movie"
        var size = 0L
        context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use {
            if (it.moveToFirst()) {
                n = it.getString(0) ?: n
                size = it.getLong(1)
            }
        }
        name = n.substringBeforeLast('.').replace(Regex("[\\\\/:*?\"<>|]"), "_").ifBlank { "movie" }
        val key = MessageDigest.getInstance("SHA-256").digest("$uri|$size".toByteArray())
            .take(12).joinToString("") { "%02x".format(it) }
        dir = File(context.filesDir, "projects/$key").apply { mkdirs() }
        srt = File(dir, "$name.en.srt")
        state = File(dir, "done")
    }

    fun cues(): List<Cue> = if (srt.exists()) Cues.parseSrt(srt.readText()) else emptyList()

    /** Movie time up to which translation is complete, or [DONE]. */
    fun doneMs(): Long = if (state.exists()) state.readText().toLongOrNull() ?: 0 else 0

    fun save(cues: List<Cue>, doneMs: Long) {
        val tmp = File(dir, "tmp")
        tmp.writeText(Cues.toSrt(cues))
        tmp.renameTo(srt)
        state.writeText(doneMs.toString())
    }

    companion object { const val DONE = Long.MAX_VALUE }
}
