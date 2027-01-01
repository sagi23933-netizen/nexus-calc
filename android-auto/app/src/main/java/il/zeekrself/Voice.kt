package il.zeekrself

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import java.util.Locale

/** Hebrew guidance over the car's speakers. Music goes quiet while a sentence is spoken. */
class Voice(context: Context, private val missing: () -> Unit) {
    private val main = Handler(Looper.getMainLooper())
    private val audio = context.getSystemService(AudioManager::class.java)
    private val sound = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build()
    private val focus = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK).setAudioAttributes(sound).build()
    private var tts: TextToSpeech? = null
    private var able: Boolean? = null // null until the speech engine has answered
    private var waiting: String? = null
    private var count = 0

    init { tts = TextToSpeech(context.applicationContext) { code -> main.post { started(code) } } }

    private fun started(code: Int) {
        val t = tts ?: return
        val locale = if (code == TextToSpeech.SUCCESS) listOf(Locale("he", "IL"), Locale("iw", "IL")).firstOrNull { t.isLanguageAvailable(it) >= TextToSpeech.LANG_AVAILABLE } else null
        able = locale != null
        if (locale == null) { if (waiting != null) missing(); waiting = null; return }
        t.language = locale; t.setAudioAttributes(sound)
        t.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(id: String?) {}
            override fun onDone(id: String?) = finished(id)
            override fun onStop(id: String?, interrupted: Boolean) = finished(id)
            @Deprecated("Deprecated in Java") override fun onError(id: String?) = finished(id)
            override fun onError(id: String?, code: Int) = finished(id)
        })
        waiting?.let { say(it) }; waiting = null
    }
    private fun finished(id: String?) { main.post { if (id == count.toString()) audio.abandonAudioFocusRequest(focus) } }

    /** A new sentence replaces the one that is still being spoken: the latest turn is the one that matters. */
    fun say(text: String) {
        when (able) {
            null -> waiting = text
            false -> missing()
            true -> { audio.requestAudioFocus(focus); tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, (++count).toString()) }
        }
    }
    fun close() { audio.abandonAudioFocusRequest(focus); tts?.shutdown(); tts = null; able = false }
}
