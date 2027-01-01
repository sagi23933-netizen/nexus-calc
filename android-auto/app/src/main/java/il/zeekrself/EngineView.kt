package il.zeekrself

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Color
import android.graphics.Rect
import android.os.SystemClock
import android.util.Log
import android.view.InputDevice
import android.view.MotionEvent
import android.view.ViewGroup
import android.webkit.ConsoleMessage
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject

/** The 3D world. Runs from the app's own assets; only live data comes from the network. */
@SuppressLint("SetJavaScriptEnabled", "ViewConstructor")
class EngineView(context: Context, private val mode: String = "") : FrameLayout(context) {
    private var web: WebView? = null
    private var ready = false
    private var crashes = 0
    private var voice: Voice? = null
    private var told = false
    /** Hears the next turn and the arrival on every change, and null when nothing is guided any more. */
    var onTrip: ((JSONObject?) -> Unit)? = null
    /** The car's own keyboard: asked for, fed with lines, and closed once a place is chosen. */
    var onSearch: (() -> Unit)? = null
    var onFound: ((JSONObject) -> Unit)? = null
    var onChosen: (() -> Unit)? = null
    private val sticky = JSONObject() // settings that a restarted engine needs again

    init { setBackgroundColor(Color.BLACK); create() }

    private fun create() {
        val loader = WebViewAssetLoader.Builder().addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(context)).build()
        ready = false
        web = WebView(context).also { w ->
            w.setBackgroundColor(Color.BLACK)
            w.settings.javaScriptEnabled = true; w.settings.domStorageEnabled = true; w.settings.allowFileAccess = false; w.settings.allowContentAccess = false; w.settings.mediaPlaybackRequiresUserGesture = true
            w.isVerticalScrollBarEnabled = false; w.isHorizontalScrollBarEnabled = false; w.overScrollMode = OVER_SCROLL_NEVER
            w.addJavascriptInterface(Host(), "CarHost")
            w.webChromeClient = object : WebChromeClient() { override fun onConsoleMessage(m: ConsoleMessage): Boolean { if (m.messageLevel() >= ConsoleMessage.MessageLevel.WARNING) Log.w("Engine", "${m.message()} @${m.lineNumber()}"); return true } }
            w.webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(v: WebView, r: WebResourceRequest) = loader.shouldInterceptRequest(r.url)
                override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest) = true // nothing ever navigates away
                override fun onRenderProcessGone(v: WebView, d: RenderProcessGoneDetail): Boolean { removeView(v); v.destroy(); web = null; ready = false; if (++crashes <= 3) postDelayed({ create() }, 800); return true }
            }
            addView(w, ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
            w.loadUrl("https://${WebViewAssetLoader.DEFAULT_DOMAIN}/assets/web/index.html$mode")
        }
    }
    private inner class Host {
        @JavascriptInterface fun ready() { post { ready = true; run("engine.push($sticky)") } }
        @JavascriptInterface fun trip(json: String) { post { onTrip?.invoke(if (json.isEmpty()) null else JSONObject(json)) } }
        @JavascriptInterface fun search() { post { onSearch?.invoke() } }
        @JavascriptInterface fun found(json: String) { post { onFound?.invoke(JSONObject(json)) } }
        @JavascriptInterface fun chosen() { post { onChosen?.invoke() } }
        @JavascriptInterface fun speak(text: String) { post { if (web != null) (voice ?: Voice(context) { mute() }.also { voice = it }).say(text.take(300)) } }
    }
    private fun mute() { if (!told) { told = true; run("engine.toast('אין קול בעברית בטלפון. אפשר להתקין אותו בהגדרות, המרת טקסט לדיבור')") } }

    private fun run(js: String) { if (ready) web?.evaluateJavascript(js, null) }
    fun push(j: JSONObject) = run("engine.push($j)")
    fun configure(s: Settings) { sticky.put("key", s.tomTomKey).put("plate", s.plate); run("engine.push($sticky)") }
    /** [free]: what the host never covers for long, in surface pixels; [now]: what is free at this moment, while its buttons show. */
    fun setVisibleArea(free: Rect, now: Rect, width: Int, height: Int) {
        val k = resources.displayMetrics.density; fun box(l: Int, t: Int, r: Int, b: Int) = JSONObject().put("l", (l / k).toDouble()).put("t", (t / k).toDouble()).put("r", (r / k).toDouble()).put("b", (b / k).toDouble())
        sticky.put("insets", box(free.left, free.top, width - free.right, height - free.bottom)).put("busy", box(now.left - free.left, now.top - free.top, free.right - now.right, free.bottom - now.bottom))
        run("engine.push($sticky)")
    }
    /** The car reports a touch as a point; the page receives it as a real finger, so every button works as on the phone. */
    fun tap(x: Float, y: Float) {
        val at = SystemClock.uptimeMillis(); fun touch(action: Int, time: Long) { val w = web ?: return; val e = MotionEvent.obtain(at, time, action, x, y, 0); e.source = InputDevice.SOURCE_TOUCHSCREEN; w.dispatchTouchEvent(e); e.recycle() }
        touch(MotionEvent.ACTION_DOWN, at); postDelayed({ touch(MotionEvent.ACTION_UP, SystemClock.uptimeMillis()) }, 50)
    }
    fun drag(dx: Float, dy: Float) { val k = resources.displayMetrics.density; run("engine.drag(${dx / k},${dy / k})") }
    /** [x], [y]: the point the fingers moved about, negative when the car does not say. */
    fun pinch(factor: Float, x: Float, y: Float) { val k = resources.displayMetrics.density; run("engine.pinch($factor,${x / k},${y / k})") }
    fun find(text: String) = run("engine.find(${JSONObject.quote(text)})")
    fun take(line: Int) = run("engine.take($line)")
    /** The keyboard drawn by the app itself, for a car whose own one has no Hebrew. */
    fun ownKeyboard() = run("engine.drive.openGo()")
    /** How hot the phone is, on Android's scale of 0 to 6. */
    fun heat(level: Int) { sticky.put("heat", level); run("engine.push({heat:$level})") }
    fun endTrip() = run("engine.drive.end()")
    /** Closes an open panel. [done] hears false when there was nothing to close. */
    fun back(done: (Boolean) -> Unit) { val w = web; if (!ready || w == null) done(false) else w.evaluateJavascript("engine.back()") { done(it == "true") } }
    fun nextCamera() = run("engine.camera()")
    fun pause() { web?.onPause() }
    fun resume() { web?.onResume() }
    fun destroy() { ready = false; voice?.close(); voice = null; removeAllViews(); web?.destroy(); web = null }
}
