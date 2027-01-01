package il.zeekrself

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.location.LocationRequest
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import androidx.car.app.CarContext
import androidx.car.app.hardware.CarHardwareManager
import androidx.car.app.hardware.common.CarValue
import androidx.car.app.hardware.common.OnCarDataAvailableListener
import androidx.car.app.hardware.info.CarHardwareLocation
import androidx.car.app.hardware.info.CarSensors
import androidx.car.app.hardware.info.Gyroscope
import androidx.car.app.hardware.info.Speed
import org.json.JSONObject

/** Reads the car (speed, gyro, position) and falls back to the phone's GPS. Emits JSON ten times a second. */
class Telemetry(private val context: Context, private val emit: (JSONObject) -> Unit) {
    private val main = Handler(Looper.getMainLooper())
    private val fusion = Fusion()
    private var running = false
    private var allowed = true
    private var location: Location? = null
    private var carLocationAt = -1_000_000L
    private val gps = context.getSystemService(LocationManager::class.java)
    private val car: CarHardwareManager? = (context as? CarContext)?.takeIf { it.carAppApiLevel >= 3 }?.let { c -> attempt("hardware") { c.getCarService(CarHardwareManager::class.java) } }

    private val onSpeed = OnCarDataAvailableListener<Speed> { s -> (value(s.rawSpeedMetersPerSecond) ?: value(s.displaySpeedMetersPerSecond))?.let { fusion.onCarSpeed(it, now()) } }
    private val onGyro = OnCarDataAvailableListener<Gyroscope> { g -> value(g.rotations)?.getOrNull(2)?.let { fusion.onGyro(-it, now()) } }
    private val onCarLocation = OnCarDataAvailableListener<CarHardwareLocation> { l -> value(l.location)?.let { carLocationAt = now(); accept(it) } }
    private val onPhoneLocation = object : LocationListener {
        override fun onLocationChanged(l: Location) { if (now() - carLocationAt > 4000) accept(l) }
        @Suppress("OVERRIDE_DEPRECATION") override fun onStatusChanged(p: String?, s: Int, e: Bundle?) {}
        override fun onProviderEnabled(p: String) {}
        override fun onProviderDisabled(p: String) {}
    }
    private val tick = object : Runnable { override fun run() { if (running) { emit(snapshot()); main.postDelayed(this, 100) } } }

    fun start() { if (running) return; running = true; subscribe(); main.post(tick) }
    /** Call again after the driver granted a permission. */
    fun refresh() { if (running) { unsubscribe(); subscribe() } }
    fun stop() { if (!running) return; running = false; main.removeCallbacks(tick); unsubscribe() }

    @SuppressLint("MissingPermission")
    private fun subscribe() {
        car?.let { c ->
            attempt("speed") { c.carInfo.addSpeedListener(context.mainExecutor, onSpeed) }
            attempt("gyro") { c.carSensors.addGyroscopeListener(CarSensors.UPDATE_RATE_UI, context.mainExecutor, onGyro) }
            attempt("car location") { c.carSensors.addCarHardwareLocationListener(CarSensors.UPDATE_RATE_UI, context.mainExecutor, onCarLocation) }
        }
        allowed = context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED; if (!allowed) return
        val provider = if (Build.VERSION.SDK_INT >= 31 && gps.hasProvider(LocationManager.FUSED_PROVIDER)) LocationManager.FUSED_PROVIDER else LocationManager.GPS_PROVIDER
        attempt("gps") {
            // Without asking for accuracy the system may answer from cell towers, which carry no speed.
            if (Build.VERSION.SDK_INT >= 31) gps.requestLocationUpdates(provider, LocationRequest.Builder(500L).setQuality(LocationRequest.QUALITY_HIGH_ACCURACY).setMinUpdateIntervalMillis(200L).build(), context.mainExecutor, onPhoneLocation)
            else gps.requestLocationUpdates(provider, 500L, 0f, onPhoneLocation, Looper.getMainLooper())
        }
        // Until the first fix, the last known place is good enough for the weather and the map.
        if (location == null) location = gps.getProviders(true).mapNotNull { p -> attempt("last $p") { gps.getLastKnownLocation(p) } }.maxByOrNull { it.time }
    }
    private fun unsubscribe() {
        car?.let { c ->
            attempt("speed") { c.carInfo.removeSpeedListener(onSpeed) }
            attempt("gyro") { c.carSensors.removeGyroscopeListener(onGyro) }
            attempt("car location") { c.carSensors.removeCarHardwareLocationListener(onCarLocation) }
        }
        gps.removeUpdates(onPhoneLocation)
    }
    private fun accept(l: Location) { location = l; fusion.onGps(if (l.hasSpeed()) l.speed else null, if (l.hasBearing()) l.bearing else null, now()) }

    private fun snapshot(): JSONObject {
        val t = now(); val j = JSONObject()
        j.put("speed", fusion.speed(t).toDouble()); j.put("yaw", fusion.yaw(t).toDouble()); j.put("headDeg", fusion.heading.toDouble())
        j.put("source", fusion.source(t) ?: JSONObject.NULL); j.put("perm", allowed)
        location?.let { j.put("pos", JSONObject().put("lat", it.latitude).put("lon", it.longitude).put("heading", fusion.heading.toDouble())) }
        return j
    }
    private fun now() = SystemClock.elapsedRealtime()
    private fun <T> value(v: CarValue<T>): T? = if (v.status == CarValue.STATUS_SUCCESS) v.value else null
    /** Cars differ in what they share; a missing sensor must never take the app down. */
    private fun <T> attempt(what: String, f: () -> T): T? = try { f() } catch (e: Exception) { Log.w("Telemetry", "$what unavailable: ${e.message}"); null }
}
