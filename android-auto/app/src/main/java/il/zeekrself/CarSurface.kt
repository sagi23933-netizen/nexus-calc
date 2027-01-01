package il.zeekrself

import android.app.Presentation
import android.graphics.Rect
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.os.Bundle
import android.util.Log
import android.view.WindowManager
import androidx.car.app.AppManager
import androidx.car.app.CarContext
import androidx.car.app.SurfaceCallback
import androidx.car.app.SurfaceContainer

/** Shows the engine on the car's map surface, by way of a virtual display that draws into it. */
class CarSurface(private val car: CarContext) : SurfaceCallback {
    private var display: VirtualDisplay? = null
    private var window: Presentation? = null
    private var engine: EngineView? = null
    private var telemetry: Telemetry? = null
    private var width = 0
    private var height = 0
    private var area: Rect? = null

    fun attach() = car.getCarService(AppManager::class.java).setSurfaceCallback(this)

    override fun onSurfaceAvailable(c: SurfaceContainer) {
        val surface = c.surface ?: return
        release(); width = c.width; height = c.height
        try {
            val d = car.getSystemService(DisplayManager::class.java).createVirtualDisplay("ZeekrSelf", c.width, c.height, c.dpi, surface, DisplayManager.VIRTUAL_DISPLAY_FLAG_OWN_CONTENT_ONLY or DisplayManager.VIRTUAL_DISPLAY_FLAG_PRESENTATION)
            display = d
            window = object : Presentation(car, d.display) {
                override fun onCreate(s: Bundle?) { super.onCreate(s); getWindow()?.addFlags(WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED); engine = EngineView(context, "?surface").also { setContentView(it) } }
            }.also { it.show() }
            engine?.configure(Settings(car)); area?.let { engine?.setVisibleArea(it, width, height) }
            telemetry = Telemetry(car) { engine?.push(it) }.also { it.start() }
        } catch (e: Exception) { Log.e("CarSurface", "cannot draw on the car screen", e); release() }
    }
    override fun onVisibleAreaChanged(r: Rect) { area = Rect(r); if (!r.isEmpty) engine?.setVisibleArea(r, width, height) }
    override fun onSurfaceDestroyed(c: SurfaceContainer) = release()
    override fun onClick(x: Float, y: Float) { engine?.nextCamera() }

    fun nextCamera() { engine?.nextCamera() }
    fun resetTrip() { engine?.resetTrip() }
    fun permissionsChanged() { telemetry?.refresh() }
    fun release() {
        telemetry?.stop(); telemetry = null; engine?.destroy(); engine = null
        try { window?.dismiss() } catch (_: Exception) {}
        window = null; display?.release(); display = null
    }
}
