package il.zeekrself

import android.app.Activity
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.WindowManager
import android.window.OnBackInvokedDispatcher

/** The world on a whole screen, live from GPS, the weather and the traffic around the car. */
open class PreviewActivity : Activity() {
    private var engine: EngineView? = null
    private var telemetry: Telemetry? = null
    private var unwatch: (() -> Unit)? = null
    /** True when another screen takes over, so no engine is started here. */
    protected open fun handOver() = false

    override fun onCreate(s: Bundle?) {
        super.onCreate(s); if (handOver()) { finish(); return }
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        val view = EngineView(this); engine = view; setContentView(view)
        // A key or plate typed on the phone reaches a car screen that is already open.
        val settings = Settings(this); view.configure(settings); unwatch = settings.watch { view.configure(settings) }
        telemetry = Telemetry(this) { view.push(it) }
        if (Build.VERSION.SDK_INT >= 33) onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT) { back() }
    }
    /** Back closes an open panel first, and only then the screen. */
    private fun back() { engine?.back { if (!it) finish() } ?: finish() }
    @Deprecated("Deprecated in Java") override fun onBackPressed() = back()
    @Suppress("DEPRECATION")
    override fun onResume() { super.onResume(); window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION; engine?.resume(); telemetry?.start() }
    override fun onPause() { telemetry?.stop(); engine?.pause(); super.onPause() }
    override fun onDestroy() { unwatch?.invoke(); engine?.destroy(); super.onDestroy() }
}
