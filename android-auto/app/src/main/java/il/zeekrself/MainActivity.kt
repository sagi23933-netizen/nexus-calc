package il.zeekrself

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.WindowInsets
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/** Phone side: permissions, live-traffic key, number plate and the same live picture. */
class MainActivity : Activity() {
    private lateinit var settings: Settings
    private lateinit var key: EditText
    private lateinit var plate: EditText
    private lateinit var grant: TextView
    private lateinit var always: TextView
    private val wanted get() = CAR_PERMISSIONS + if (Build.VERSION.SDK_INT >= 33) listOf(Manifest.permission.POST_NOTIFICATIONS) else emptyList()

    override fun onCreate(s: Bundle?) {
        super.onCreate(s); settings = Settings(this)
        val col = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; layoutDirection = View.LAYOUT_DIRECTION_RTL; setPadding(dp(22), dp(28), dp(22), dp(28)) }
        col.addView(text("Zeekr Self", 30f, Color.WHITE, true)); col.addView(text("הזיקר שלך על הכביש שבו אתה נוסע באמת, עם ניווט, עומס ומזג אוויר חיים.", 16f, SOFT))
        col.addView(button("פתח על מסך הטלפון", ACCENT) { save(); startActivity(Intent(this, PreviewActivity::class.java)) })
        grant = button("", PANEL) { requestPermissions(wanted.toTypedArray(), 1) }; col.addView(grant)
        always = button("אפשר מיקום תמיד, לפתיחה ישירות מהרכב", PANEL) { requestPermissions(arrayOf(Manifest.permission.ACCESS_BACKGROUND_LOCATION), 2) }; col.addView(always)
        col.addView(text("ניווט ועומס תנועה חי", 19f, Color.WHITE, true)); col.addView(text("המפתח של TomTom (developer.tomtom.com) מפעיל את הניווט, את חיפוש הכתובות ואת העומס שקובע כמה מכוניות רואים. בלי מפתח מוצגים רק הכביש, המפה, המהירות ומזג האוויר.", 15f, SOFT))
        key = field("מפתח TomTom", settings.tomTomKey, InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS); col.addView(key)
        col.addView(text("מספר הרכב על הלוחית", 19f, Color.WHITE, true)); plate = field("ריק = לוחית ZEEKR 7GT", settings.plate, InputType.TYPE_CLASS_PHONE); col.addView(plate)
        col.addView(text("להפעלה ברכב", 19f, Color.WHITE, true))
        col.addView(text(getString(R.string.car_help), 15f, SOFT))
        if (packageName == "il.zeekrself" && !fromStore()) col.addView(text("לפי הרישום בטלפון, האפליקציה הותקנה מקובץ רגיל, ולכן Android Auto לא יציג אותה ברכב.", 15f, ACCENT))
        col.addView(button("קרדיטים ורישיונות", PANEL) { android.app.AlertDialog.Builder(this).setTitle("קרדיטים").setMessage(assets.open("web/credits.txt").bufferedReader().readText()).setPositiveButton("סגור", null).show() })
        val scroll = ScrollView(this).apply { addView(col) }
        if (Build.VERSION.SDK_INT >= 30) scroll.setOnApplyWindowInsetsListener { v, i -> val b = i.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.ime()); v.setPadding(b.left, b.top, b.right, b.bottom); i }
        setContentView(scroll)
    }
    override fun onResume() { super.onResume(); refresh() }
    override fun onPause() { save(); super.onPause() }
    override fun onRequestPermissionsResult(c: Int, p: Array<out String>, r: IntArray) { super.onRequestPermissionsResult(c, p, r); refresh() }

    private fun refresh() { val ok = checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED; grant.text = if (ok) "הרשאת מיקום פעילה ✓" else "אשר מיקום ונתוני רכב"; always.visibility = if (ok && packageName == "il.zeekrself" && Build.VERSION.SDK_INT >= 29 && checkSelfPermission(Manifest.permission.ACCESS_BACKGROUND_LOCATION) != PackageManager.PERMISSION_GRANTED) View.VISIBLE else View.GONE }
    /** Android Auto lists a navigation app only when the phone has the store on record as its installer. */
    private fun fromStore() = try { (if (Build.VERSION.SDK_INT >= 30) packageManager.getInstallSourceInfo(packageName).installingPackageName else @Suppress("DEPRECATION") packageManager.getInstallerPackageName(packageName)) == "com.android.vending" } catch (_: Exception) { true }
    private fun save() { settings.tomTomKey = key.text.toString(); settings.plate = plate.text.toString() }

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()
    private fun round(c: Int) = GradientDrawable().apply { setColor(c); cornerRadius = dp(12).toFloat() }
    private fun params(top: Int) = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = dp(top) }
    private fun text(t: String, size: Float, color: Int, bold: Boolean = false) = TextView(this).apply { text = t; textSize = size; setTextColor(color); setLineSpacing(0f, 1.15f); if (bold) setTypeface(typeface, android.graphics.Typeface.BOLD); layoutParams = params(if (bold) 24 else 8) }
    private fun button(t: String, bg: Int, run: () -> Unit) = TextView(this).apply { text = t; textSize = 17f; setTextColor(if (bg == ACCENT) Color.BLACK else Color.WHITE); gravity = Gravity.CENTER; minHeight = dp(54); background = round(bg); isClickable = true; isFocusable = true; layoutParams = params(14); setOnClickListener { run() } }
    private fun field(hintText: String, value: String, type: Int) = EditText(this).apply { hint = hintText; setText(value); inputType = type; textSize = 17f; setTextColor(Color.WHITE); setHintTextColor(SOFT); background = round(PANEL); setPadding(dp(16), dp(14), dp(16), dp(14)); layoutParams = params(12) }
    private companion object { val SOFT = Color.parseColor("#A9B2BD"); val PANEL = Color.parseColor("#1B2129"); val ACCENT = Color.parseColor("#FF6A3D") }
}
