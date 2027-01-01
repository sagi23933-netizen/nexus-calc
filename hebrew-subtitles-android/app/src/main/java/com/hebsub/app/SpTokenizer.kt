package com.hebsub.app

import org.json.JSONObject
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.text.Normalizer

/** SentencePiece unigram tokenizer, reading the .spm model and Marian's vocab.json. */
class SpTokenizer(spm: File, vocab: File) {
    private val scores = HashMap<String, Float>()
    private val ids = HashMap<String, Int>()
    private val pieces: Array<String?>
    private var maxLen = 1
    private var unkScore = 0f
    val eos: Int
    val pad: Int
    private val unk: Int

    init {
        readPieces(spm.readBytes())
        unkScore = (scores.values.minOrNull() ?: 0f) - 10f
        val j = JSONObject(vocab.readText())
        for (k in j.keys()) ids[k] = j.getInt(k)
        pieces = arrayOfNulls(ids.values.max() + 1)
        for ((k, v) in ids) pieces[v] = k
        eos = ids.getValue("</s>")
        pad = ids.getValue("<pad>")
        unk = ids.getValue("<unk>")
    }

    private fun readPieces(bytes: ByteArray) {
        val b = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
        while (b.hasRemaining()) {
            val tag = varint(b)
            if (tag != 0x0A) { skip(b, tag and 7); continue }
            val end = varint(b).let { it + b.position() }
            var piece = ""
            var score = 0f
            var type = 1
            while (b.position() < end) {
                when (val t = varint(b)) {
                    0x0A -> piece = ByteArray(varint(b)).also { b.get(it) }.toString(Charsets.UTF_8)
                    0x15 -> score = b.float
                    0x18 -> type = varint(b)
                    else -> skip(b, t and 7)
                }
            }
            if (type == 1 || type == 4) {
                scores[piece] = score
                maxLen = maxOf(maxLen, piece.length)
            }
        }
    }

    private fun varint(b: ByteBuffer): Int {
        var r = 0L
        var s = 0
        while (true) {
            val x = b.get().toInt()
            r = r or ((x and 127).toLong() shl s)
            if (x >= 0) return r.toInt()
            s += 7
        }
    }

    private fun skip(b: ByteBuffer, wire: Int) {
        val n = when (wire) { 0 -> { varint(b); 0 } 1 -> 8; 2 -> varint(b); 5 -> 4; else -> error("bad spm file") }
        b.position(b.position() + n)
    }

    fun encode(text: String): LongArray {
        val norm = Normalizer.normalize(text, Normalizer.Form.NFKC).trim().replace(Regex("\\s+"), " ")
        val s = "▁" + norm.replace(' ', '▁')
        val best = FloatArray(s.length + 1) { Float.NEGATIVE_INFINITY }
        val from = IntArray(s.length + 1)
        best[0] = 0f
        for (i in s.indices) {
            if (best[i] == Float.NEGATIVE_INFINITY) continue
            for (j in i + 1..minOf(s.length, i + maxLen)) {
                val sc = scores[s.substring(i, j)] ?: if (j == i + 1) unkScore else continue
                if (best[i] + sc > best[j]) { best[j] = best[i] + sc; from[j] = i }
            }
        }
        val out = ArrayList<Long>()
        var e = s.length
        while (e > 0) {
            out += (ids[s.substring(from[e], e)] ?: unk).toLong()
            e = from[e]
        }
        out.reverse()
        out += eos.toLong()
        return out.toLongArray()
    }

    fun decode(tokens: List<Int>): String = tokens
        .filter { it != eos && it != pad && it != unk }
        .joinToString("") { pieces[it] ?: "" }
        .replace('▁', ' ').trim()
}
