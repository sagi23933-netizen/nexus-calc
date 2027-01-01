package com.hebsub.app

import com.k2fsa.sherpa.onnx.FeatureConfig
import com.k2fsa.sherpa.onnx.OfflineModelConfig
import com.k2fsa.sherpa.onnx.OfflineRecognizer
import com.k2fsa.sherpa.onnx.OfflineRecognizerConfig
import com.k2fsa.sherpa.onnx.OfflineWhisperModelConfig
import com.k2fsa.sherpa.onnx.SileroVadModelConfig
import com.k2fsa.sherpa.onnx.Vad
import com.k2fsa.sherpa.onnx.VadModelConfig
import java.io.File

/** 16 kHz audio in, timed English cues out: speech detection, Hebrew transcription, translation. */
class SpeechPipeline(
    models: File,
    vadModel: File,
    threads: Int,
    private val onCues: (cues: List<Cue>, doneMs: Long) -> Unit,
) : AutoCloseable {
    private val translator = Translator(models, threads)
    private val asr = OfflineRecognizer(
        config = OfflineRecognizerConfig(
            featConfig = FeatureConfig(sampleRate = RATE, featureDim = 80),
            modelConfig = OfflineModelConfig(
                whisper = OfflineWhisperModelConfig(
                    encoder = File(models, "turbo-encoder.int8.onnx").path,
                    decoder = File(models, "turbo-decoder.int8.onnx").path,
                    language = "he",
                    task = "transcribe",
                ),
                tokens = File(models, "turbo-tokens.txt").path,
                numThreads = threads,
                modelType = "whisper",
            ),
        ),
    )
    private val vad = Vad(
        config = VadModelConfig(
            sileroVadModelConfig = SileroVadModelConfig(
                model = vadModel.path,
                threshold = 0.4f,
                minSilenceDuration = 0.35f,
                minSpeechDuration = 0.2f,
                maxSpeechDuration = 12f,
            ),
            sampleRate = RATE,
        ),
    )
    private var baseMs = 0L
    private val history = History(40 * RATE)

    /** Sets the movie time of the first sample that will be passed to [accept]. */
    fun startAt(ms: Long) { baseMs = ms }

    fun accept(samples: FloatArray) {
        history.add(samples)
        vad.acceptWaveform(samples)
        drain()
    }

    fun finish() {
        vad.flush()
        drain()
    }

    private fun drain() {
        while (!vad.empty()) {
            val seg = vad.front()
            vad.pop()
            val start = baseMs + seg.start * 1000L / RATE
            val end = start + seg.samples.size * 1000L / RATE
            // The detector reacts a moment late and would cut off the first syllable.
            val audio = history.before(seg.start, PRE_ROLL) + seg.samples
            val pairs = sentences(transcribe(audio)).map { it to translator.translate(it) }
            onCues(Cues.build(start, end, pairs), end)
        }
    }

    fun transcribe(samples: FloatArray): String {
        val s = asr.createStream()
        try {
            s.setOption("max_tokens_per_second", "25") // Hebrew needs far more tokens than English
            s.acceptWaveform(samples, RATE)
            asr.decode(s)
            return asr.getResult(s).text.trim()
        } finally {
            s.release()
        }
    }

    override fun close() {
        vad.release()
        asr.release()
        translator.close()
    }

    companion object {
        const val RATE = 16000
        private const val PRE_ROLL = RATE / 4
        private val PHANTOM = listOf("תודה על הצפייה", "תודה שצפיתם", "תודה רבה על הצפייה")

        /** Splits a transcript into sentences, dropping phrases Whisper invents over music. */
        fun sentences(text: String): List<String> = text
            .split(Regex("(?<=[.?!…])\\s+"))
            .map { it.trim() }
            .filter { s -> s.any { it.isLetterOrDigit() } && s.trim('.', '!', ' ') !in PHANTOM }
    }
}

/** The most recent [capacity] samples of a stream, addressed by absolute position. */
class History(private val capacity: Int) {
    private val ring = FloatArray(capacity)
    private var total = 0L

    fun add(samples: FloatArray) {
        for (v in samples) ring[(total++ % capacity).toInt()] = v
    }

    /** Up to [count] samples that precede [position]. */
    fun before(position: Long, count: Int): FloatArray {
        val from = maxOf(position - count, total - capacity, 0L)
        return FloatArray(maxOf(0L, position - from).toInt()) { ring[((from + it) % capacity).toInt()] }
    }
}
