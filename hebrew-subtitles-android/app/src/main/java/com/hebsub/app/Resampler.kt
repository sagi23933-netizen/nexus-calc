package com.hebsub.app

/** Streaming conversion of interleaved PCM to 16 kHz mono by area averaging. */
class Resampler(private val inRate: Int, private val channels: Int) {
    private val step = inRate / 16000.0
    private var need = step
    private var acc = 0.0

    fun process(pcm: FloatArray, n: Int = pcm.size): FloatArray {
        val frames = n / channels
        val out = FloatArray((frames / step).toInt() + 2)
        var o = 0
        for (f in 0 until frames) {
            val s = mono(pcm, f * channels)
            var left = 1.0
            while (left >= need) {
                out[o++] = ((acc + s * need) / step).toFloat()
                left -= need
                acc = 0.0
                need = step
            }
            acc += s * left
            need -= left
        }
        return out.copyOf(o)
    }

    /** In surround tracks the dialogue is in the centre channel, so that one dominates. */
    private fun mono(p: FloatArray, i: Int): Double = when {
        channels == 1 -> p[i].toDouble()
        channels >= 6 -> 0.7 * p[i + 2] + 0.15 * (p[i] + p[i + 1])
        else -> (p[i] + p[i + 1]) * 0.5
    }
}
