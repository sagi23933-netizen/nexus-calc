package com.hebsub.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.sin

class LogicTest {
    @Test fun cuesCoverTheSpokenTimeInOrder() {
        val long = "This is a rather long sentence that cannot possibly fit on the two lines that one subtitle is allowed to have on screen."
        val cues = Cues.build(10_000, 20_000, listOf("אבג" to "Hi.", "א".repeat(27) to long))
        assertEquals(Cue(10_000, 11_000, "Hi."), cues.first())
        assertEquals(20_000.0, cues.last().endMs.toDouble(), 1.0)
        cues.zipWithNext { a, b -> assertEquals(a.endMs, b.startMs) }
        assertTrue(cues.all { c -> c.text.lines().let { l -> l.size <= 2 && l.all { it.length <= 42 } } })
        assertEquals("Hi. $long", cues.joinToString(" ") { it.text.replace("\n", " ") })
    }

    @Test fun lookupAndPolish() {
        val cues = Cues.polish(listOf(Cue(0, 300, "a"), Cue(600, 700, "b"), Cue(5000, 7000, "c")))
        assertEquals(listOf(600L, 1600L, 7000L), cues.map { it.endMs })
        assertEquals("b", Cues.at(cues, 600)?.text)
        assertNull(Cues.at(cues, 3000))
        assertNull(Cues.at(cues, 7000))
    }

    @Test fun srtRoundTrip() {
        val cues = listOf(Cue(0, 1500, "One\ntwo"), Cue(3_723_004, 3_724_000, "Three"))
        assertTrue("01:02:03,004 --> 01:02:04,000" in Cues.toSrt(cues))
        assertEquals(cues, Cues.parseSrt(Cues.toSrt(cues)))
    }

    @Test fun resamplerKeepsTimeAndPitch() {
        for (rate in listOf(8000, 16000, 44100, 48000)) {
            val r = Resampler(rate, 2)
            val pcm = FloatArray(rate * 2 * 2) { sin(2 * PI * 200 * (it / 2) / rate).toFloat() }
            val out = (0 until pcm.size step 1000)
                .flatMap { r.process(pcm.copyOfRange(it, minOf(it + 1000, pcm.size))).asList() }
            assertTrue("$rate: ${out.size}", abs(out.size - 32000) <= 2)
            assertEquals(400.0, out.zipWithNext().count { (a, b) -> a <= 0 && b > 0 }.toDouble(), 2.0)
        }
    }

    @Test fun sentencesAndPhantoms() {
        assertEquals(listOf("מה שלומך?", "טוב."), SpeechPipeline.sentences("מה שלומך? טוב. ..."))
        assertEquals(emptyList<String>(), SpeechPipeline.sentences("תודה על הצפייה."))
    }

    @Test fun historyReturnsSamplesBeforeAPosition() {
        val h = History(10)
        h.add(FloatArray(25) { it.toFloat() })
        assertEquals(listOf(17f, 18f, 19f), h.before(20, 3).asList())
        assertEquals(listOf(15f, 16f), h.before(17, 5).asList())
        assertEquals(0, History(10).before(0, 3).size)
    }
}
