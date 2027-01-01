package il.zeekrself

import android.content.Intent
import android.graphics.Rect
import android.graphics.SurfaceTexture
import android.view.Surface
import androidx.car.app.CarContext
import androidx.car.app.HandshakeInfo
import androidx.car.app.SurfaceContainer
import androidx.car.app.model.Action
import androidx.car.app.model.Distance
import androidx.car.app.model.Row
import androidx.car.app.model.SearchTemplate
import androidx.car.app.navigation.NavigationManager
import androidx.car.app.navigation.model.Maneuver
import androidx.car.app.navigation.model.NavigationTemplate
import androidx.car.app.testing.SessionController
import androidx.car.app.testing.TestCarContext
import androidx.car.app.testing.navigation.TestNavigationManager
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ApplicationProvider
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNotSame
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** The navigation build against the library's own stand-in for a car. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class CarTest {
    private lateinit var car: TestCarContext
    private val turn = """{"text":"פנו ימינה","street":"ז׳בוטינסקי","icon":"turn","side":"right","exit":0,"d":480,"t":40,"left":12300,"time":900,"eta":1800000000000,"to":"הרצל 12","road":"דרך נמיר","off":false}"""

    @Before fun setUp() { car = TestCarContext.createCarContext(ApplicationProvider.getApplicationContext()); CarContext::class.java.getDeclaredMethod("updateHandshakeInfo", HandshakeInfo::class.java).apply { isAccessible = true }.invoke(car, HandshakeInfo("il.zeekrself.test", 7)) }

    @Test fun theCarGetsANavigationScreenThatPassesTouchesOn() {
        val service = Robolectric.setupService(DriveCarService::class.java)
        val session = service.onCreateSession(); val control = SessionController(session, car, Intent())
        control.moveToState(Lifecycle.State.RESUMED)
        val screen = car.getCarService(androidx.car.app.ScreenManager::class.java).top; val template = screen.onGetTemplate()
        assertTrue(template is NavigationTemplate); template as NavigationTemplate
        assertEquals("touches arrive only with the pan action", listOf(Action.TYPE_PAN), template.mapActionStrip!!.actions.map { it.type })
        assertEquals(1, template.actionStrip!!.actions.size)
        control.moveToState(Lifecycle.State.DESTROYED)
    }
    /** The car's own keyboard: opened from the picture, fed by the engine, closed by a choice. */
    @Test fun searchingOnTheCarsOwnKeyboard() {
        (car.lifecycleOwner.lifecycle as androidx.lifecycle.LifecycleRegistry).currentState = Lifecycle.State.RESUMED
        val service = Robolectric.setupService(DriveCarService::class.java); val control = SessionController(service.onCreateSession(), car, Intent()); control.moveToState(Lifecycle.State.RESUMED)
        val screens = car.getCarService(androidx.car.app.ScreenManager::class.java); val drive = screens.top; val surface = DriveScreen::class.java.getDeclaredField("surface").apply { isAccessible = true }.get(drive) as CarSurface
        surface.onSearch!!(); surface.onSearch!!(); val s = screens.top as SearchScreen; assertEquals("one tap, one screen", 2, screens.stackSize)
        assertTrue("nothing is known yet", (s.onGetTemplate() as SearchTemplate).isLoading)
        surface.onFound!!(JSONObject("""{"list":[{"t":"דיזנגוף 50","s":"1.2 ק״מ · תל אביב","k":"place"},{"t":"בית","s":"","k":"home"},{"t":"","s":"","k":"?"}],"hint":"","busy":true}"""))
        val t = s.onGetTemplate() as SearchTemplate; assertEquals(3, t.itemList!!.items.size); assertEquals("דיזנגוף 50", (t.itemList!!.items[0] as Row).title.toString()); assertEquals("1.2 ק״מ · תל אביב", (t.itemList!!.items[0] as Row).texts[0].toString()); assertEquals(Action.TYPE_BACK, t.headerAction!!.type); assertTrue(t.isShowKeyboardByDefault)
        surface.onFound!!(JSONObject("""{"list":[${(1..30).joinToString(",") { """{"t":"רחוב $it","s":"עיר","k":"street"}""" }}]}""")); assertTrue("never more lines than the car takes", (s.onGetTemplate() as SearchTemplate).itemList!!.items.size in 1..30)
        surface.onFound!!(JSONObject("""{"list":[],"hint":"לא נמצאו תוצאות."}""")); assertEquals("לא נמצאו תוצאות.", (s.onGetTemplate() as SearchTemplate).itemList!!.noItemsMessage.toString())
        s.onSearchTextChanged("דיז\"נגוף'"); s.onSearchSubmitted("x"); surface.onChosen!!(); assertSame(drive, screens.top); assertNull(surface.onFound); control.moveToState(Lifecycle.State.DESTROYED)
    }
    @Test fun theTripReachesTheCarAndEnds() {
        var stopped = 0; val manager = car.getCarService(NavigationManager::class.java) as TestNavigationManager; val trip = CarTrip(car) { stopped++ }
        trip.update(null); assertEquals(0, manager.navigationEndedCount)
        trip.update(JSONObject(turn)); trip.update(JSONObject(turn).put("d", 300)); assertEquals(1, manager.navigationStartedCount); assertEquals(2, manager.tripsSent.size)
        val t = manager.tripsSent.last(); assertEquals("פנו ימינה", t.steps[0].cue.toString()); assertEquals(Maneuver.TYPE_TURN_NORMAL_RIGHT, t.steps[0].maneuver!!.type); assertEquals(300.0, t.stepTravelEstimates[0].remainingDistance!!.displayDistance, 0.0)
        assertEquals(900L, t.destinationTravelEstimates[0].remainingTimeSeconds)
        trip.update(null); trip.update(null); assertEquals(1, manager.navigationEndedCount); assertEquals(0, stopped)
    }
    @Test fun anyArrowAndAnyTripIsAccepted() {
        for (i in listOf("turn", "bear", "sharp", "uturn", "round", "pin", "straight", "new one")) for (s in listOf("left", "right", "")) for (x in 0..3) assertNotNull(tripOf(JSONObject(turn).put("icon", i).put("side", s).put("exit", x)))
        assertEquals(Maneuver.TYPE_TURN_SLIGHT_LEFT, maneuver("bear", "left", 0).type); assertEquals(2, maneuver("round", "", 2).roundaboutExitNumber)
        assertTrue(tripOf(JSONObject(turn).put("off", true)).isLoading); assertNotNull(tripOf(JSONObject(turn).put("street", "").put("road", "").put("to", "").put("t", 0).put("d", 0)))
    }
    @Test fun distancesReadLikeTheScreen() {
        assertEquals(Distance.UNIT_METERS, distance(480).displayUnit); assertEquals(480.0, distance(484).displayDistance, 0.0); assertEquals(1.2, distance(1240).displayDistance, 1e-9); assertEquals(Distance.UNIT_KILOMETERS, distance(12300).displayUnit); assertEquals(0.0, distance(-5).displayDistance, 0.0)
    }
    @Test fun thePictureDoesNotJumpWithTheCarsButtons() {
        val a = FreeArea(); assertEquals(Rect(0, 90, 1280, 720), a.add(Rect(0, 90, 1280, 720))); assertEquals(Rect(0, 0, 1280, 720), a.add(Rect(0, 0, 1280, 720))); assertEquals(Rect(0, 0, 1280, 720), a.add(Rect(0, 90, 1180, 720)))
        a.clear(); assertEquals(Rect(200, 0, 900, 500), a.add(Rect(200, 0, 900, 500)))
    }
    @Test fun aLostSurfaceKeepsTheEngineAndNothingCrashesWithoutOne() {
        val s = CarSurface(car); s.onClick(5f, 5f); s.onScroll(1f, 2f); s.onScale(-1f, -1f, 1.2f); s.onVisibleAreaChanged(Rect(0, 0, 10, 10)); s.release(); s.endTrip()
    }
    @Test fun theWorldSurvivesAVisitToAnotherApp() {
        val s = CarSurface(car)
        fun box(w: Int, h: Int) = SurfaceContainer(Surface(SurfaceTexture(0)), w, h, 160)
        fun engine() = CarSurface::class.java.getDeclaredField("engine").apply { isAccessible = true }.get(s)
        s.onSurfaceAvailable(box(1280, 720)); val first = engine(); assertNotNull("the engine is on the car's screen", first)
        s.onVisibleAreaChanged(Rect(0, 90, 1280, 720)); s.onClick(40f, 700f); s.onScroll(3f, 4f); s.onScale(1f, 1f, 1.1f)
        s.onSurfaceDestroyed(box(1280, 720)); s.onSurfaceAvailable(box(1280, 720)); assertSame("same screen, same engine", first, engine())
        s.onSurfaceAvailable(box(800, 720)); assertNotSame("a split screen is a new picture", first, engine()); s.release(); assertNull(engine())
    }
}
