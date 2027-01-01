package il.zeekrself

import androidx.car.app.CarContext
import androidx.car.app.Screen
import androidx.car.app.constraints.ConstraintManager
import androidx.car.app.model.Action
import androidx.car.app.model.ActionStrip
import androidx.car.app.model.CarColor
import androidx.car.app.model.CarIcon
import androidx.car.app.model.ItemList
import androidx.car.app.model.Row
import androidx.car.app.model.SearchTemplate
import androidx.car.app.model.Template
import androidx.core.graphics.drawable.IconCompat
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import org.json.JSONObject

/** Where to? Typed or spoken on the car's own keyboard, which answers as fast as the car does. The lines come from the engine. */
class SearchScreen(car: CarContext, private val surface: CarSurface) : Screen(car), SearchTemplate.SearchCallback {
    private var found: JSONObject? = null
    private val room = try { car.getCarService(ConstraintManager::class.java).getContentLimit(ConstraintManager.CONTENT_LIMIT_TYPE_LIST) } catch (_: Exception) { 6 }

    init {
        surface.onFound = { found = it; invalidate() }; surface.onChosen = { screenManager.popToRoot() }; surface.find("")
        lifecycle.addObserver(object : DefaultLifecycleObserver { override fun onDestroy(owner: LifecycleOwner) { surface.onFound = null; surface.onChosen = null } })
    }
    override fun onSearchTextChanged(searchText: String) = surface.find(searchText)
    override fun onSearchSubmitted(searchText: String) = surface.find(searchText)

    private fun icon(id: Int) = CarIcon.Builder(IconCompat.createWithResource(carContext, id)).setTint(CarColor.DEFAULT).build()
    override fun onGetTemplate(): Template {
        val t = SearchTemplate.Builder(this).setHeaderAction(Action.BACK).setShowKeyboardByDefault(true).setSearchHint(carContext.getString(R.string.search_hint))
            .setActionStrip(ActionStrip.Builder().addAction(Action.Builder().setIcon(icon(R.drawable.ic_keyboard)).setOnClickListener { screenManager.popToRoot(); surface.ownKeyboard() }.build()).build())
        val f = found; val lines = f?.optJSONArray("list"); val n = lines?.length() ?: 0
        if (f == null || (n == 0 && f.optBoolean("busy"))) return t.setLoading(true).build()
        val list = ItemList.Builder().setNoItemsMessage(f.optString("hint").ifEmpty { carContext.getString(R.string.search_none) })
        for (i in 0 until minOf(n, room)) {
            val q = lines!!.getJSONObject(i); val row = Row.Builder().setTitle(q.optString("t").ifEmpty { "–" }).setOnClickListener { surface.take(i) }
            q.optString("s").takeIf { it.isNotEmpty() }?.let { row.addText(it) }
            row.setImage(icon(ICONS[q.optString("k")] ?: R.drawable.ic_place)); list.addItem(row.build())
        }
        return t.setItemList(list.build()).build()
    }
    private companion object { val ICONS = mapOf("home" to R.drawable.ic_home, "work" to R.drawable.ic_work, "fuel" to R.drawable.ic_fuel, "charge" to R.drawable.ic_charge, "recent" to R.drawable.ic_recent) }
}
