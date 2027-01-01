package il.nexus.drive

import android.app.Activity
import android.os.Bundle
import android.view.View
import android.view.WindowManager

/** The same picture on the phone: a scripted demo, or live from the phone's GPS. */
class PreviewActivity : Activity() {
    private lateinit var engine: EngineView
    private var telemetry: Telemetry? = null
    override fun onCreate(s: Bundle?) {
        super.onCreate(s); window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        val demo = intent.getBooleanExtra("demo", true); engine = EngineView(this, demo); setContentView(engine); engine.configure(Settings(this))
        if (!demo) { telemetry = Telemetry(this) { engine.push(it) } }
    }
    @Suppress("DEPRECATION")
    override fun onResume() { super.onResume(); window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION; engine.resume(); telemetry?.start() }
    override fun onPause() { telemetry?.stop(); engine.pause(); super.onPause() }
    override fun onDestroy() { engine.destroy(); super.onDestroy() }
}
