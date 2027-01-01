package il.zeekrself

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Color
import android.graphics.Rect
import android.util.Log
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
        @JavascriptInterface fun speak(text: String) { post { if (web != null) (voice ?: Voice(context) { mute() }.also { voice = it }).say(text.take(300)) } }
    }
    private fun mute() { if (!told) { told = true; run("engine.toast('אין קול בעברית בטלפון. אפשר להתקין אותו בהגדרות, המרת טקסט לדיבור')") } }

    private fun run(js: String) { if (ready) web?.evaluateJavascript(js, null) }
    fun push(j: JSONObject) = run("engine.push($j)")
    fun configure(s: Settings) { sticky.put("key", s.tomTomKey).put("plate", s.plate); run("engine.push($sticky)") }
    /** Area not covered by the host's buttons, in surface pixels. */
    fun setVisibleArea(r: Rect, width: Int, height: Int) {
        val k = resources.displayMetrics.density
        sticky.put("insets", JSONObject().put("l", (r.left / k).toDouble()).put("t", (r.top / k).toDouble()).put("r", ((width - r.right) / k).toDouble()).put("b", ((height - r.bottom) / k).toDouble()))
        run("engine.push($sticky)")
    }
    /** Closes an open panel. [done] hears false when there was nothing to close. */
    fun back(done: (Boolean) -> Unit) { val w = web; if (!ready || w == null) done(false) else w.evaluateJavascript("engine.back()") { done(it == "true") } }
    fun nextCamera() = run("engine.camera()")
    fun resetTrip() = run("engine.resetTrip()")
    fun pause() { web?.onPause() }
    fun resume() { web?.onResume() }
    fun destroy() { ready = false; voice?.close(); voice = null; removeAllViews(); web?.destroy(); web = null }
}
