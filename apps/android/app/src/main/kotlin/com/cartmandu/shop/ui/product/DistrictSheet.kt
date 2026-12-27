package com.cartmandu.shop.ui.product

import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.selectable
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.data.Load
import com.cartmandu.shop.data.Loader
import com.cartmandu.shop.rules.Language
import com.cartmandu.shop.ui.parts.FailedState
import com.cartmandu.shop.ui.parts.Sheet
import com.cartmandu.shop.ui.parts.WaitingNote
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

/** All 77 districts by province. The choice is kept for every product after this one. */
@Composable
fun DistrictSheet(chosen: String?, onChoose: (String) -> Unit, onClose: () -> Unit) {
    val t = LocalTexts.current
    val shop = LocalShop.current
    val scope = rememberCoroutineScope()
    val locations = remember { Loader(scope) { shop.catalogue.locations() }.load() }
    Sheet(t("delivery.chooseDistrict"), onClose) {
        when (val state = locations.state) {
            Load.Waiting -> WaitingNote()
            is Load.Failed -> FailedState(state.error, { locations.load() })
            is Load.Ready -> LazyColumn {
                for (province in state.value.provinces) {
                    item(key = province.nameEn) {
                        Text(
                            if (t.language == Language.NE) province.nameNe else province.nameEn,
                            style = Shop.type.label,
                            color = Colours.inkSoft,
                            modifier = Modifier.padding(start = 20.dp, top = 14.dp, bottom = 4.dp).semantics { heading() },
                        )
                    }
                    items(province.districts, key = { "${province.nameEn}-$it" }) { district ->
                        District(district, on = district == chosen) { onChoose(district) }
                    }
                }
            }
        }
    }
}

@Composable
private fun District(name: String, on: Boolean, onChoose: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().selectable(on, role = Role.RadioButton, onClick = onChoose)
            .heightIn(min = 48.dp).padding(horizontal = 20.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            name,
            style = if (on) Shop.type.bodyBold else Shop.type.body,
            color = if (on) Colours.navyAction else Colours.ink,
            modifier = Modifier.weight(1f),
        )
        if (on) Icon(Icons.check, contentDescription = null, tint = Colours.navyAction)
    }
}
