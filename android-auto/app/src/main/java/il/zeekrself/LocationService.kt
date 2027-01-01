package il.zeekrself

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.util.Log

/** Keeps GPS flowing while the app is on the car screen and the phone is locked. */
class LocationService : Service() {
    override fun onBind(i: Intent?) = null
    override fun onStartCommand(i: Intent?, flags: Int, id: Int): Int {
        getSystemService(NotificationManager::class.java).createNotificationChannel(NotificationChannel("drive", "נסיעה", NotificationManager.IMPORTANCE_LOW))
        val n = Notification.Builder(this, "drive").setSmallIcon(R.drawable.ic_camera).setContentTitle("Zeekr Self פעיל ברכב").setOngoing(true).build()
        try { if (Build.VERSION.SDK_INT >= 29) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION) else startForeground(1, n) } catch (e: Exception) { Log.w("LocationService", "no foreground location: ${e.message}"); stopSelf() }
        return START_NOT_STICKY
    }
    companion object {
        /** An ordinary start: when the system refuses the position from the background, the app must go on and not be closed for a broken promise. */
        fun start(c: Context) { try { c.startService(Intent(c, LocationService::class.java)) } catch (e: Exception) { Log.w("LocationService", "not started: ${e.message}") } }
        fun stop(c: Context) { c.stopService(Intent(c, LocationService::class.java)) }
    }
}
