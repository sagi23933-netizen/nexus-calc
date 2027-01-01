package il.zeekrself

import android.util.Log
import androidx.car.app.CarContext
import androidx.car.app.model.Distance
import androidx.car.app.navigation.NavigationManager
import androidx.car.app.navigation.NavigationManagerCallback
import androidx.car.app.navigation.model.Destination
import androidx.car.app.navigation.model.Maneuver
import androidx.car.app.navigation.model.Step
import androidx.car.app.navigation.model.TravelEstimate
import androidx.car.app.navigation.model.Trip
import java.time.Instant
import java.time.ZoneId
import java.time.ZonedDateTime
import org.json.JSONObject

/** Tells the car what is being guided, so that it can show the next turn on its instrument panel and silence other navigation. */
class CarTrip(car: CarContext, private val stop: () -> Unit) {
    private val manager = car.getCarService(NavigationManager::class.java)
    private var on = false

    init { manager.setNavigationManagerCallback(object : NavigationManagerCallback { override fun onStopNavigation() { on = false; stop() } }) }

    fun update(j: JSONObject?) {
        try {
            if (j == null) { end(); return }
            if (!on) { manager.navigationStarted(); on = true }
            manager.updateTrip(tripOf(j))
        } catch (e: Exception) { Log.w("CarTrip", "the car did not take the trip: ${e.message}") }
    }
    fun end() { if (on) { on = false; try { manager.navigationEnded() } catch (e: Exception) { Log.w("CarTrip", "not ended: ${e.message}") } } }
}

fun distance(m: Int): Distance = when {
    m >= 9950 -> Distance.create(Math.round(m / 1000.0).toDouble(), Distance.UNIT_KILOMETERS)
    m >= 950 -> Distance.create(Math.round(m / 100.0) / 10.0, Distance.UNIT_KILOMETERS_P1)
    else -> Distance.create(maxOf(0L, Math.round(m / 10.0) * 10).toDouble(), Distance.UNIT_METERS)
}

/** The engine's arrows in the car's own words. */
fun maneuver(icon: String, side: String, exit: Int): Maneuver {
    val right = side != "left"; fun pick(r: Int, l: Int) = if (right) r else l
    return when (icon) {
        "turn" -> Maneuver.Builder(pick(Maneuver.TYPE_TURN_NORMAL_RIGHT, Maneuver.TYPE_TURN_NORMAL_LEFT))
        "bear" -> Maneuver.Builder(pick(Maneuver.TYPE_TURN_SLIGHT_RIGHT, Maneuver.TYPE_TURN_SLIGHT_LEFT))
        "sharp" -> Maneuver.Builder(pick(Maneuver.TYPE_TURN_SHARP_RIGHT, Maneuver.TYPE_TURN_SHARP_LEFT))
        "uturn" -> Maneuver.Builder(pick(Maneuver.TYPE_U_TURN_RIGHT, Maneuver.TYPE_U_TURN_LEFT))
        "round" -> if (exit > 0) Maneuver.Builder(Maneuver.TYPE_ROUNDABOUT_ENTER_AND_EXIT_CCW).setRoundaboutExitNumber(exit) else Maneuver.Builder(Maneuver.TYPE_ROUNDABOUT_ENTER_CCW)
        "pin" -> Maneuver.Builder(Maneuver.TYPE_DESTINATION)
        else -> Maneuver.Builder(Maneuver.TYPE_STRAIGHT)
    }.build()
}

fun tripOf(j: JSONObject): Trip {
    fun at(seconds: Long) = ZonedDateTime.ofInstant(Instant.ofEpochMilli(j.getLong("eta") - (j.getLong("time") - seconds) * 1000), ZoneId.systemDefault())
    fun estimate(metres: Int, seconds: Long) = TravelEstimate.Builder(distance(metres), at(seconds)).setRemainingTimeSeconds(maxOf(0, seconds)).build()
    val b = Trip.Builder(); j.optString("road").takeIf { it.isNotEmpty() }?.let { b.setCurrentRoad(it) }
    if (j.optBoolean("off")) return b.setLoading(true).build()
    val step = Step.Builder(j.getString("text")).setManeuver(maneuver(j.optString("icon"), j.optString("side"), j.optInt("exit"))); j.optString("street").takeIf { it.isNotEmpty() }?.let { step.setRoad(it) }
    return b.addStep(step.build(), estimate(j.getInt("d"), j.getLong("t"))).addDestination(Destination.Builder().setName(j.optString("to").ifEmpty { "יעד" }).build(), estimate(j.getInt("left"), j.getLong("time"))).build()
}
