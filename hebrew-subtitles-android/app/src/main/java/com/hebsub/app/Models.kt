package com.hebsub.app

import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/** The speech and translation models, downloaded once to the app's private storage. */
object Models {
    private class Item(val url: String, val size: Long) {
        val name = url.substringAfterLast('/')
    }

    private const val WHISPER = "https://huggingface.co/csukuangfj/sherpa-onnx-whisper-turbo/resolve/2ca6ff69fc878651b770880507669577ac41c2ff"
    private const val OPUS = "https://huggingface.co/client-onnx-hub/opus-mt-tc-big-he-en/resolve/0ec955fae38bae0dc5fb41645aaa62b8a137b40e"

    private val ITEMS = listOf(
        Item("$WHISPER/turbo-tokens.txt", 816730),
        Item("$OPUS/source.spm", 881489),
        Item("$OPUS/vocab.json", 2072892),
        Item("$OPUS/onnx/encoder_model_quantized.onnx", 138724329),
        Item("$OPUS/onnx/decoder_model_merged_quantized.onnx", 226371225),
        Item("$WHISPER/turbo-decoder.int8.onnx", 361080764),
        Item("$WHISPER/turbo-encoder.int8.onnx", 674716297),
    )
    val totalBytes = ITEMS.sumOf { it.size }

    fun ready(dir: File) = ITEMS.all { File(dir, it.name).length() == it.size }

    /** Downloads what is missing, continuing partial files. Calls [progress] with bytes present. */
    fun download(dir: File, cancelled: () -> Boolean, progress: (Long) -> Unit) {
        dir.mkdirs()
        var before = 0L
        for (item in ITEMS) {
            val target = File(dir, item.name)
            if (target.length() != item.size) fetch(item, target, cancelled) { progress(before + it) }
            before += item.size
            progress(before)
        }
    }

    private fun fetch(item: Item, target: File, cancelled: () -> Boolean, progress: (Long) -> Unit) {
        val part = File(target.path + ".part")
        if (part.length() > item.size) part.delete()
        var failures = 0
        while (part.length() < item.size) {
            val before = part.length()
            try {
                val c = URL(item.url).openConnection() as HttpURLConnection
                c.connectTimeout = 20000
                c.readTimeout = 30000
                val have = part.length()
                if (have > 0) c.setRequestProperty("Range", "bytes=$have-")
                try {
                    val code = c.responseCode
                    if (code != 200 && code != 206) throw IOException("HTTP $code")
                    FileOutputStream(part, code == 206).use { out ->
                        c.inputStream.use { input ->
                            val buf = ByteArray(1 shl 16)
                            var n = if (code == 206) have else 0L
                            while (true) {
                                if (cancelled()) return
                                val r = input.read(buf)
                                if (r < 0) break
                                out.write(buf, 0, r)
                                n += r
                                progress(n)
                            }
                        }
                    }
                } finally {
                    c.disconnect()
                }
                if (part.length() > item.size) { part.delete(); throw IOException("Unexpected size: ${item.name}") }
            } catch (e: IOException) {
                failures = if (part.length() > before) 0 else failures + 1
                if (failures >= 5) throw e
                Thread.sleep(2000)
            }
        }
        if (!part.renameTo(target)) throw IOException("Cannot save ${item.name}")
    }
}
