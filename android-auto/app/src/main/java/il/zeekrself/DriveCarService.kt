package il.zeekrself

import android.Manifest
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.util.Log
import androidx.car.app.CarAppService
import androidx.car.app.CarContext
import androidx.car.app.Screen
import androidx.car.app.Session
import androidx.car.app.model.Action
import androidx.car.app.model.ActionStrip
import androidx.car.app.model.CarIcon
import androidx.car.app.model.Template
import androidx.car.app.navigation.model.NavigationTemplate
import androidx.car.app.validation.HostValidator
import androidx.core.graphics.drawable.IconCompat
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner

val CAR_PERMISSIONS = listOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION, "com.google.android.gms.permission.CAR_SPEED")

class DriveCarService : CarAppService() {
    override fun createHostValidator(): HostValidator =
        if (applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0) HostValidator.ALLOW_ALL_HOSTS_VALIDATOR
        else HostValidator.Builder(applicationContext).addAllowedHosts(androidx.car.app.R.array.hosts_allowlist_sample).build()

    override fun onCreateSession() = object : Session() {
        override fun onCreateScreen(intent: Intent): Screen {
            lateinit var trip: CarTrip
            val surface = CarSurface(carContext) { trip.update(it) }
            trip = CarTrip(carContext) { surface.endTrip() }; surface.attach()
            lifecycle.addObserver(object : DefaultLifecycleObserver {
                override fun onDestroy(owner: LifecycleOwner) { trip.end(); surface.release(); LocationService.stop(carContext) }
            })
            return DriveScreen(carContext, surface)
        }
    }
}

class DriveScreen(car: CarContext, private val surface: CarSurface) : Screen(car) {
    init {
        surface.onSearch = { if (screenManager.top === this) screenManager.push(SearchScreen(car, surface)) }
        val missing = CAR_PERMISSIONS.filter { car.checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }
        if (Manifest.permission.ACCESS_FINE_LOCATION !in missing) LocationService.start(car)
        // The question appears on the phone, and only when something is missing.
        if (missing.isNotEmpty()) try { car.requestPermissions(missing) { granted, _ -> if (Manifest.permission.ACCESS_FINE_LOCATION in granted) LocationService.start(car); surface.permissionsChanged() } } catch (e: Exception) { Log.w("DriveScreen", "cannot ask for permissions: ${e.message}") }
    }
    override fun onGetTemplate(): Template {
        fun button(icon: Int, run: () -> Unit) = Action.Builder().setIcon(CarIcon.Builder(IconCompat.createWithResource(carContext, icon)).build()).setOnClickListener(run).build()
        // Without the pan action the car keeps every touch to itself, and the buttons in the picture would be dead.
        return NavigationTemplate.Builder().setActionStrip(ActionStrip.Builder().addAction(button(R.drawable.ic_camera) { surface.nextCamera() }).build()).setMapActionStrip(ActionStrip.Builder().addAction(Action.PAN).build()).build()
    }
}
