package il.nexus.drive

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class FusionTest {
    @Test fun carSpeedWinsUntilItGoesStale() {
        val f = Fusion(); assertNull(f.source(0)); assertEquals(0f, f.speed(0), 0f)
        f.onGps(20f, 90f, 1000); assertEquals("gps", f.source(1000)); assertEquals(20f, f.speed(1000), 0f)
        f.onCarSpeed(21f, 1500); assertEquals("car", f.source(2000)); assertEquals(21f, f.speed(2000), 0f)
        f.onGps(18f, 90f, 5000); assertEquals("gps", f.source(5000)); assertEquals(18f, f.speed(5000), 0f)
        assertNull(f.source(20000)); assertEquals(0f, f.speed(20000), 0f)
    }
    @Test fun turnRateIsPositiveToTheRightAndCrossesNorth() {
        val f = Fusion(); f.onGps(15f, 355f, 1000); f.onGps(15f, 5f, 2000)
        assertEquals(Math.toRadians(10.0).toFloat(), f.yaw(2000), 1e-4f); f.onGps(15f, 355f, 3000); assertEquals(Math.toRadians(-10.0).toFloat(), f.yaw(3000), 1e-4f)
    }
    @Test fun standstillIgnoresCourseAndNoise() {
        val f = Fusion(); f.onGps(15f, 40f, 1000); f.onGps(0.3f, 220f, 2000); assertEquals(40f, f.heading, 0f); assertEquals(0f, f.speed(2000), 0f); assertEquals(0f, f.yaw(2000), 0f)
    }
    @Test fun plates() {
        assertEquals("123-45-678", formatPlate("12345678")); assertEquals("12-345-67", formatPlate("12-345-67")); assertEquals("", formatPlate("123")); assertEquals("", formatPlate(""))
    }
}
