package com.cartmandu.shop.ui.parts

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.selectable
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.data.Load
import com.cartmandu.shop.data.Loader
import com.cartmandu.shop.data.Province
import com.cartmandu.shop.rules.Language
import com.cartmandu.shop.rules.isMeant
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

/** All 77 districts by province. */
@Composable
fun DistrictSheet(chosen: String?, onChoose: (Province, String) -> Unit, onClose: () -> Unit) {
    val t = LocalTexts.current
    val shop = LocalShop.current
    val scope = rememberCoroutineScope()
    val locations = remember { Loader(scope) { shop.catalogue.locations() }.load() }
    Sheet(t("delivery.chooseDistrict"), onClose) {
        when (val state = locations.state) {
            Load.Waiting -> WaitingNote()
            is Load.Failed -> FailedState(state.error, { locations.load() })
            is Load.Ready -> Districts(state.value.provinces, chosen, onChoose)
        }
    }
}

@Composable
private fun Districts(provinces: List<Province>, chosen: String?, onChoose: (Province, String) -> Unit) {
    val t = LocalTexts.current
    var part by rememberSaveable { mutableStateOf("") }
    val found = provinces.mapNotNull { province ->
        val districts = province.districts.filter { isMeant(part, it, t.nepaliDistrict(it)) }
        if (districts.isEmpty()) null else province to districts.sortedBy(t::district)
    }
    Field(
        t("app.findDistrict"),
        part,
        { part = it },
        Modifier.padding(horizontal = 20.dp),
        keyboard = keys(done = true).copy(autoCorrectEnabled = false),
    )
    LazyColumn(Modifier.fillMaxHeight().imePadding()) {
        if (found.isEmpty()) item { Text(t("app.noDistrict"), Modifier.padding(20.dp), color = Colours.inkSoft) }
        for ((province, districts) in found) {
            item(key = province.nameEn) {
                Text(
                    if (t.language == Language.NE) province.nameNe else province.nameEn,
                    style = Shop.type.label,
                    color = Colours.inkSoft,
                    modifier = Modifier.padding(start = 20.dp, top = 14.dp, bottom = 4.dp).semantics { heading() },
                )
            }
            items(districts, key = { "${province.nameEn}-$it" }) { district ->
                District(district, on = district == chosen) { onChoose(province, district) }
            }
        }
    }
}

/** With its name in the other language, for who knows only that one. */
@Composable
private fun District(name: String, on: Boolean, onChoose: () -> Unit) {
    val t = LocalTexts.current
    val (first, second) = if (t.language == Language.NE) t.district(name) to name else name to t.nepaliDistrict(name)
    Row(
        Modifier.fillMaxWidth().selectable(on, role = Role.RadioButton, onClick = onChoose)
            .heightIn(min = 48.dp).padding(horizontal = 20.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(first, style = if (on) Shop.type.bodyBold else Shop.type.body, color = if (on) Colours.navyAction else Colours.ink)
        Text(second, style = Shop.type.lead, color = Colours.inkSoft, modifier = Modifier.weight(1f))
        if (on) Icon(Icons.check, contentDescription = null, tint = Colours.navyAction)
    }
}
