package com.hebsub.app

import org.junit.Assume.assumeTrue
import org.junit.Test
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * Runs the real models on a raw 48 kHz stereo 16-bit file. Needs HEBSUB_MODELS (model folder),
 * HEBSUB_PCM (audio), HEBSUB_OUT (subtitles to write) and the sherpa-onnx JNI library for the host.
 */
class PipelineTest {
    @Test fun transcribeAndTranslate() {
        val models = System.getenv("HEBSUB_MODELS")
        assumeTrue(models != null)
        val raw = ByteBuffer.wrap(File(System.getenv("HEBSUB_PCM")).readBytes()).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer()
        val pcm = FloatArray(raw.remaining()) { raw.get(it) / 32768f }
        val cues = mutableListOf<Cue>()
        val t = System.nanoTime()
        SpeechPipeline(File(models!!), File("src/main/assets/silero_vad.onnx"), 4) { c, _ -> cues += c }.use { p ->
            p.startAt(0)
            val r = Resampler(48000, 2)
            for (i in pcm.indices step 4096) p.accept(r.process(pcm.copyOfRange(i, minOf(i + 4096, pcm.size))))
            p.finish()
        }
        val secs = (System.nanoTime() - t) / 1e9
        File(System.getenv("HEBSUB_OUT")).writeText(Cues.toSrt(Cues.polish(cues)) + "TIME %.1f s for %.1f s of audio\n".format(secs, pcm.size / 96000.0))
    }
}
