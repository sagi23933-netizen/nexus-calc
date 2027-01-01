package il.zeekrself

import android.content.Context
import android.content.SharedPreferences

/** What the driver chose on the phone. Kept on the device only. */
class Settings(context: Context) {
    private val p = context.getSharedPreferences("settings", Context.MODE_PRIVATE)
    var tomTomKey: String
        get() = p.getString("key", "")!!
        set(v) = p.edit().putString("key", v.trim()).apply()
    var plate: String
        get() = p.getString("plate", "")!!
        set(v) = p.edit().putString("plate", formatPlate(v)).apply()

    /** Runs [changed] on every edit until the returned function is called. */
    fun watch(changed: () -> Unit): () -> Unit {
        val l = SharedPreferences.OnSharedPreferenceChangeListener { _, _ -> changed() }
        p.registerOnSharedPreferenceChangeListener(l)
        return { p.unregisterOnSharedPreferenceChangeListener(l) }
    }
}

/** Israeli plates: 7 digits are written 12-345-67, 8 digits 123-45-678. Anything else means "no number". */
fun formatPlate(raw: String): String {
    val d = raw.filter { it in '0'..'9' }
    return when (d.length) {
        7 -> "${d.substring(0, 2)}-${d.substring(2, 5)}-${d.substring(5)}"
        8 -> "${d.substring(0, 3)}-${d.substring(3, 5)}-${d.substring(5)}"
        else -> ""
    }
}
