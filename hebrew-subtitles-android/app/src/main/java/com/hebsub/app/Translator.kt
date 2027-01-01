package com.hebsub.app

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OnnxTensorLike
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import java.io.File
import java.nio.FloatBuffer
import java.nio.LongBuffer

/** Hebrew to English text translation with the OPUS-MT Marian model (greedy, cached decoding). */
class Translator(dir: File, threads: Int) : AutoCloseable {
    private val env = OrtEnvironment.getEnvironment()
    private val tok = SpTokenizer(File(dir, "source.spm"), File(dir, "vocab.json"))
    private val encoder: OrtSession
    private val decoder: OrtSession
    private val pastNames: List<String>
    private val heads = 16L
    private val headDim = 64L

    init {
        val opts = OrtSession.SessionOptions().apply { setIntraOpNumThreads(threads) }
        encoder = env.createSession(File(dir, "encoder_model_quantized.onnx").path, opts)
        decoder = env.createSession(File(dir, "decoder_model_merged_quantized.onnx").path, opts)
        pastNames = decoder.inputNames.filter { it.startsWith("past_key_values.") }
    }

    fun translate(text: String): String {
        val ids = tok.encode(text)
        val shape = longArrayOf(1, ids.size.toLong())
        val open = ArrayList<AutoCloseable>()
        try {
            val input = OnnxTensor.createTensor(env, LongBuffer.wrap(ids), shape).also { open += it }
            val mask = OnnxTensor.createTensor(env, LongBuffer.wrap(LongArray(ids.size) { 1 }), shape).also { open += it }
            val enc = encoder.run(mapOf("input_ids" to input, "attention_mask" to mask)).also { open += it }
            val hidden = enc.get(0) as OnnxTensor
            val empty = OnnxTensor.createTensor(env, FloatBuffer.allocate(0), longArrayOf(1, heads, 0, headDim)).also { open += it }
            val first = OnnxTensor.createTensor(env, booleanArrayOf(false)).also { open += it }
            val cached = OnnxTensor.createTensor(env, booleanArrayOf(true)).also { open += it }

            val past = HashMap<String, OnnxTensorLike>()
            for (n in pastNames) past[n] = empty
            val out = ArrayList<Int>()
            var last = tok.pad
            var previous: OrtSession.Result? = null
            val limit = ids.size * 2 + 20
            while (out.size < limit) {
                OnnxTensor.createTensor(env, LongBuffer.wrap(longArrayOf(last.toLong())), longArrayOf(1, 1)).use { cur ->
                    val feed = HashMap<String, OnnxTensorLike>(past)
                    feed["input_ids"] = cur
                    feed["encoder_attention_mask"] = mask
                    feed["encoder_hidden_states"] = hidden
                    feed["use_cache_branch"] = if (out.isEmpty()) first else cached
                    val res = decoder.run(feed)
                    for (n in pastNames) {
                        // The cross-attention cache is only produced by the first step.
                        if (out.isNotEmpty() && ".encoder." in n) continue
                        past[n] = res.get(n.replace("past_key_values", "present")).get() as OnnxTensor
                    }
                    last = argmax((res.get("logits").get() as OnnxTensor).floatBuffer, out)
                    if (out.isEmpty()) open += res else { previous?.close(); previous = res }
                }
                if (last == tok.eos) break
                out += last
            }
            previous?.close()
            return tok.decode(out)
        } finally {
            open.asReversed().forEach { it.close() }
        }
    }

    /** Best next token, never padding and never completing a 4-gram that was already produced. */
    private fun argmax(logits: FloatBuffer, out: List<Int>): Int {
        val banned = HashSet<Int>().apply { add(tok.pad) }
        if (out.size >= 4) {
            val tail = out.subList(out.size - 3, out.size)
            for (i in 0..out.size - 4) if (out.subList(i, i + 3) == tail) banned += out[i + 3]
        }
        var best = tok.eos
        var score = Float.NEGATIVE_INFINITY
        for (i in 0 until logits.remaining()) {
            val v = logits.get(i)
            if (v > score && i !in banned) { score = v; best = i }
        }
        return best
    }

    override fun close() {
        encoder.close()
        decoder.close()
    }
}
