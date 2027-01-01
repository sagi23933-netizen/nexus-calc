package il.zeekrself

import android.app.Activity
import android.os.Bundle
import android.view.View
import android.view.WindowManager

/** The same picture on the phone: a scripted demo, or live from the phone's GPS. */
open class PreviewActivity : Activity() {
    protected open val parked = false
    private var engine: EngineView? = null
    /** True when another screen takes over, so no engine is started here. */
    protected open fun handOver() = false
    private var telemetry: Telemetry? = null
    override fun onCreate(s: Bundle?) {
        super.onCreate(s); if (handOver()) { finish(); return }
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        val demo = parked || intent.getBooleanExtra("demo", true); val view = EngineView(this, if (parked) "?demo&park" else if (demo) "?demo" else ""); engine = view; setContentView(view); view.configure(Settings(this))
        // Parked, the drive is simulated: only the position is used, to look up the real weather.
        if (parked) telemetry = Telemetry(this) { j -> j.optJSONObject("pos")?.let { view.push(org.json.JSONObject().put("pos", it)) } }
        else if (!demo) { telemetry = Telemetry(this) { view.push(it) } }
    }
    @Suppress("DEPRECATION")
    override fun onResume() { super.onResume(); window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION; engine?.resume(); telemetry?.start() }
    override fun onPause() { telemetry?.stop(); engine?.pause(); super.onPause() }
    override fun onDestroy() { engine?.destroy(); super.onDestroy() }
}
