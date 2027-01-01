package il.zeekrself

import android.app.Presentation
import android.graphics.Rect
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.util.Log
import android.view.WindowManager
import androidx.car.app.AppManager
import androidx.car.app.CarContext
import androidx.car.app.SurfaceCallback
import androidx.car.app.SurfaceContainer
import org.json.JSONObject

/** Shows the engine on the car's map surface, by way of a virtual display that draws into it, and hands it the car's touches. */
class CarSurface(private val car: CarContext, private val onTrip: (JSONObject?) -> Unit = {}) : SurfaceCallback {
    var onSearch: (() -> Unit)? = null
    var onFound: ((JSONObject) -> Unit)? = null
    var onChosen: (() -> Unit)? = null
    private var warmth: PowerManager.OnThermalStatusChangedListener? = null
    private var display: VirtualDisplay? = null
    private var window: Presentation? = null
    private var engine: EngineView? = null
    private var telemetry: Telemetry? = null
    private var unwatch: (() -> Unit)? = null
    private var width = 0
    private var height = 0
    private var dpi = 0
    private val area = FreeArea()

    fun attach() = car.getCarService(AppManager::class.java).setSurfaceCallback(this)

    override fun onSurfaceAvailable(c: SurfaceContainer) {
        val surface = c.surface ?: return
        // Back from another app: the world is still there and only needs somewhere to draw.
        val d0 = display; if (d0 != null && window?.isShowing == true && c.width == width && c.height == height && c.dpi == dpi) { d0.surface = surface; return }
        release(); width = c.width; height = c.height; dpi = c.dpi; area.clear()
        try {
            val d = car.getSystemService(DisplayManager::class.java).createVirtualDisplay("ZeekrSelf", c.width, c.height, c.dpi, surface, DisplayManager.VIRTUAL_DISPLAY_FLAG_OWN_CONTENT_ONLY or DisplayManager.VIRTUAL_DISPLAY_FLAG_PRESENTATION)
            display = d
            window = object : Presentation(car, d.display) {
                override fun onCreate(s: Bundle?) { super.onCreate(s); getWindow()?.addFlags(WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED); engine = EngineView(context, "?surface").also { it.onTrip = onTrip; it.onSearch = { onSearch?.invoke() }; it.onFound = { f -> onFound?.invoke(f) }; it.onChosen = { onChosen?.invoke() }; setContentView(it) } }
            }.also { it.show() }
            // A key or plate typed on the phone reaches the car's screen at once.
            val settings = Settings(car); engine?.configure(settings); unwatch = settings.watch { engine?.configure(settings) }
            telemetry = Telemetry(car) { engine?.push(it) }.also { it.start() }
            // A phone in a hot car: the picture gets lighter before the system slows everything down.
            if (Build.VERSION.SDK_INT >= 29) try { PowerManager.OnThermalStatusChangedListener { engine?.heat(it) }.let { car.getSystemService(PowerManager::class.java).addThermalStatusListener(car.mainExecutor, it); warmth = it } } catch (e: Exception) { Log.w("CarSurface", "no word about the phone's warmth: $e") }
        } catch (e: Exception) { Log.e("CarSurface", "cannot draw on the car screen", e); release() }
    }
    override fun onVisibleAreaChanged(r: Rect) { if (!r.isEmpty && width > 0) engine?.setVisibleArea(area.add(r), r, width, height) }
    /** Another app fills the screen. Guidance goes on speaking, so only the drawing stops. */
    override fun onSurfaceDestroyed(c: SurfaceContainer) { display?.surface = null }
    override fun onClick(x: Float, y: Float) { engine?.tap(x, y) }
    override fun onScroll(dx: Float, dy: Float) { engine?.drag(dx, dy) }
    override fun onScale(x: Float, y: Float, factor: Float) { engine?.pinch(factor, x, y) }

    fun nextCamera() { engine?.nextCamera() }
    fun find(text: String) { engine?.find(text) }
    fun take(line: Int) { engine?.take(line) }
    fun ownKeyboard() { engine?.ownKeyboard() }
    fun endTrip() { engine?.endTrip() }
    fun permissionsChanged() { telemetry?.refresh() }
    fun release() {
        if (Build.VERSION.SDK_INT >= 29) warmth?.let { car.getSystemService(PowerManager::class.java).removeThermalStatusListener(it) }
        warmth = null; unwatch?.invoke(); unwatch = null; telemetry?.stop(); telemetry = null; engine?.destroy(); engine = null
        try { window?.dismiss() } catch (_: Exception) {}
        window = null; display?.release(); display = null
    }
}

/** The host's buttons come and go, and the free area with them. The picture keeps to the largest area seen, so that it never jumps. */
class FreeArea {
    private var all: Rect? = null
    fun clear() { all = null }
    fun add(r: Rect): Rect = Rect(all?.apply { union(r) } ?: Rect(r).also { all = it })
}
