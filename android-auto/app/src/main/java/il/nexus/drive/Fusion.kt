package il.nexus.drive

/** Chooses the best speed, heading and turn rate out of the car's own data and GPS. Times are milliseconds. */
class Fusion {
    private var carSpeed = 0f; private var carAt = NEVER
    private var gpsSpeed = 0f; private var gpsAt = NEVER
    private var bearing = Float.NaN; private var bearingAt = NEVER
    private var gpsYaw = 0f
    private var gyro = 0f; private var gyroAt = NEVER
    var heading = 0f; private set

    fun onCarSpeed(mps: Float, now: Long) { carSpeed = kotlin.math.abs(mps); carAt = now }
    fun onGyro(yawRight: Float, now: Long) { gyro = yawRight; gyroAt = now }

    fun onGps(speed: Float?, course: Float?, now: Long) {
        if (speed != null) { gpsSpeed = if (speed < 0.5f) 0f else speed; gpsAt = now }
        if (course == null || (speed ?: 0f) < 1.5f) { gpsYaw = 0f; return } // the course means nothing at a standstill
        val dt = (now - bearingAt) / 1000f
        gpsYaw = if (!bearing.isNaN() && dt in 0.2f..3f) Math.toRadians(turn(bearing, course).toDouble()).toFloat() / dt else 0f
        bearing = course; bearingAt = now; heading = course
    }

    /** "car", "gps" or null when neither is fresh. */
    fun source(now: Long) = when { now - carAt < 3000 -> "car"; now - gpsAt < 5000 -> "gps"; else -> null }
    fun speed(now: Long) = when (source(now)) { "car" -> carSpeed; "gps" -> gpsSpeed; else -> 0f }
    /** Radians per second, positive to the right. */
    fun yaw(now: Long) = when { now - gyroAt < 1000 -> gyro; now - bearingAt < 2500 -> gpsYaw; else -> 0f }

    companion object {
        private const val NEVER = -1_000_000L
        /** Shortest signed turn from a to b in degrees. */
        fun turn(a: Float, b: Float) = ((b - a) % 360f + 540f) % 360f - 180f
    }
}
