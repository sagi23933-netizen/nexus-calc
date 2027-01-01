package com.hebsub.app

import android.content.Context
import android.media.AudioFormat
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.net.Uri
import java.nio.ByteOrder

class NoAudioException : Exception()

/** Decodes a movie's audio track to 16 kHz mono, keeping it aligned to the movie's clock. */
object AudioReader {
    /**
     * Decodes from [fromMs] to the end. [onStart] gets the movie time of the first sample.
     */
    fun read(
        context: Context,
        uri: Uri,
        fromMs: Long,
        cancelled: () -> Boolean,
        onStart: (Long) -> Unit,
        onSamples: (FloatArray) -> Unit,
    ) {
        val ex = MediaExtractor()
        var codec: MediaCodec? = null
        try {
            ex.setDataSource(context, uri, null)
            val track = pickTrack(ex) ?: throw NoAudioException()
            ex.selectTrack(track)
            if (fromMs > 0) ex.seekTo(fromMs * 1000, MediaExtractor.SEEK_TO_CLOSEST_SYNC)
            val format = ex.getTrackFormat(track)
            codec = MediaCodec.createDecoderByType(format.getString(MediaFormat.KEY_MIME)!!)
            codec.configure(format, null, null, 0)
            codec.start()

            var rate = format.getInteger(MediaFormat.KEY_SAMPLE_RATE)
            var channels = format.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
            var floatPcm = false
            var resampler: Resampler? = null
            var originUs = -1L
            var produced = 0L
            var inputDone = false
            val info = MediaCodec.BufferInfo()
            while (!cancelled()) {
                if (!inputDone) {
                    val i = codec.dequeueInputBuffer(10000)
                    if (i >= 0) {
                        val n = ex.readSampleData(codec.getInputBuffer(i)!!, 0)
                        if (n < 0) {
                            codec.queueInputBuffer(i, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                            inputDone = true
                        } else {
                            codec.queueInputBuffer(i, 0, n, ex.sampleTime, 0)
                            ex.advance()
                        }
                    }
                }
                val o = codec.dequeueOutputBuffer(info, 10000)
                if (o == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                    val f = codec.outputFormat
                    rate = f.getInteger(MediaFormat.KEY_SAMPLE_RATE)
                    channels = f.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
                    floatPcm = f.containsKey(MediaFormat.KEY_PCM_ENCODING) &&
                        f.getInteger(MediaFormat.KEY_PCM_ENCODING) == AudioFormat.ENCODING_PCM_FLOAT
                    resampler = null
                }
                if (o < 0) continue
                if (info.size > 0) {
                    val buf = codec.getOutputBuffer(o)!!.order(ByteOrder.nativeOrder())
                    buf.position(info.offset).limit(info.offset + info.size)
                    val pcm = if (floatPcm) {
                        FloatArray(info.size / 4).also { buf.asFloatBuffer().get(it) }
                    } else {
                        val s = buf.asShortBuffer()
                        FloatArray(info.size / 2) { s.get(it) / 32768f }
                    }
                    if (originUs < 0) {
                        originUs = info.presentationTimeUs
                        onStart(originUs / 1000)
                    }
                    // A hole in the audio track would make every later subtitle early: fill it.
                    val expected = (info.presentationTimeUs - originUs) * 16 / 1000
                    while (expected - produced > 1600) {
                        val gap = minOf(expected - produced, 16000L).toInt()
                        onSamples(FloatArray(gap))
                        produced += gap
                    }
                    val r = resampler ?: Resampler(rate, channels).also { resampler = it }
                    val out = r.process(pcm)
                    produced += out.size
                    if (out.isNotEmpty()) onSamples(out)
                }
                codec.releaseOutputBuffer(o, false)
                if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) return
            }
        } finally {
            codec?.release()
            ex.release()
        }
    }

    /** Prefers a track marked as Hebrew, otherwise the first audio track. */
    private fun pickTrack(ex: MediaExtractor): Int? {
        val audio = (0 until ex.trackCount).filter {
            ex.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true
        }
        return audio.firstOrNull {
            val f = ex.getTrackFormat(it)
            f.containsKey(MediaFormat.KEY_LANGUAGE) && f.getString(MediaFormat.KEY_LANGUAGE) in setOf("heb", "he", "iw")
        } ?: audio.firstOrNull()
    }
}
