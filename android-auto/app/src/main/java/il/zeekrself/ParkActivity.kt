package il.zeekrself

import android.content.Intent
import android.view.Display

/**
 * The one entry point of the parked build. Android Auto lists the same activity that the phone launches,
 * so on the car's screen it shows the drive and on the phone it opens the settings.
 * Android Auto closes it when the car starts to move.
 */
class ParkActivity : PreviewActivity() {
    override val parked = true
    @Suppress("DEPRECATION")
    override fun handOver(): Boolean {
        if (windowManager.defaultDisplay.displayId != Display.DEFAULT_DISPLAY) return false
        startActivity(Intent(this, MainActivity::class.java)); return true
    }
}
