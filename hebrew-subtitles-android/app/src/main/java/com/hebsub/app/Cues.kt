package com.hebsub.app

data class Cue(val startMs: Long, val endMs: Long, val text: String)

object Cues {
    private const val LINE = 42
    private const val MIN_MS = 1000L

    /** Wraps text into lines of at most [LINE] characters, breaking at spaces. */
    fun wrap(text: String): List<String> {
        val lines = mutableListOf<String>()
        var cur = StringBuilder()
        for (w in text.trim().split(Regex("\\s+"))) {
            if (cur.isNotEmpty() && cur.length + 1 + w.length > LINE) {
                lines += cur.toString()
                cur = StringBuilder()
            }
            if (cur.isNotEmpty()) cur.append(' ')
            cur.append(w)
        }
        if (cur.isNotEmpty()) lines += cur.toString()
        return lines
    }

    /**
     * Spreads translated sentences over the time in which they were spoken. Each sentence gets
     * a share of the segment proportional to the length of its Hebrew source, and long
     * sentences are split into consecutive two-line cues.
     */
    fun build(startMs: Long, endMs: Long, sentences: List<Pair<String, String>>): List<Cue> {
        val kept = sentences.filter { it.second.isNotBlank() }
        val total = kept.sumOf { it.first.length.coerceAtLeast(1) }.toDouble()
        val out = mutableListOf<Cue>()
        var t = startMs.toDouble()
        for ((src, dst) in kept) {
            val span = (endMs - startMs) * src.length.coerceAtLeast(1) / total
            val blocks = wrap(dst).chunked(2).map { it.joinToString("\n") }
            val chars = blocks.sumOf { it.length }.toDouble()
            for (b in blocks) {
                val d = span * b.length / chars
                out += Cue(t.toLong(), (t + d).toLong(), b)
                t += d
            }
        }
        return out
    }

    /** Keeps very short cues readable without letting them run into the next one. */
    fun polish(cues: List<Cue>): List<Cue> = cues.mapIndexed { i, c ->
        val limit = cues.getOrNull(i + 1)?.startMs ?: Long.MAX_VALUE
        c.copy(endMs = maxOf(c.endMs, minOf(c.startMs + MIN_MS, limit)))
    }

    fun at(cues: List<Cue>, ms: Long): Cue? {
        var lo = 0
        var hi = cues.size - 1
        while (lo <= hi) {
            val mid = (lo + hi) / 2
            val c = cues[mid]
            if (ms < c.startMs) hi = mid - 1 else if (ms >= c.endMs) lo = mid + 1 else return c
        }
        return null
    }

    private fun stamp(ms: Long) =
        "%02d:%02d:%02d,%03d".format(java.util.Locale.US, ms / 3600000, ms / 60000 % 60, ms / 1000 % 60, ms % 1000)

    fun toSrt(cues: List<Cue>) = buildString {
        cues.forEachIndexed { i, c ->
            append("${i + 1}\n${stamp(c.startMs)} --> ${stamp(c.endMs)}\n${c.text}\n\n")
        }
    }

    private val TIME = Regex("(\\d+):(\\d+):(\\d+),(\\d+) --> (\\d+):(\\d+):(\\d+),(\\d+)")

    fun parseSrt(s: String): List<Cue> = s.split("\n\n").mapNotNull { block ->
        val lines = block.trim('\n').split("\n")
        val m = lines.getOrNull(1)?.let { TIME.find(it) } ?: return@mapNotNull null
        val n = m.groupValues.drop(1).map { it.toLong() }
        Cue(
            n[0] * 3600000 + n[1] * 60000 + n[2] * 1000 + n[3],
            n[4] * 3600000 + n[5] * 60000 + n[6] * 1000 + n[7],
            lines.drop(2).joinToString("\n"),
        )
    }
}
