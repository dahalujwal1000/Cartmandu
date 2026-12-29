package com.cartmandu.shop.ui.parts

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

/** The district that all prices with delivery are for, and under it [what] delivery there is like. The whole
 *  row opens the list of districts. */
@Composable
fun DeliverTo(what: String?) {
    val t = LocalTexts.current
    val prefs = LocalShop.current.prefs
    var choosing by rememberSaveable { mutableStateOf(false) }
    Row(
        Modifier.fillMaxWidth().clickable(role = Role.Button) { choosing = true }.heightIn(min = 60.dp)
            .padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Icon(Icons.pin, contentDescription = null, tint = Colours.navyAction, modifier = Modifier.size(22.dp))
        Column(Modifier.weight(1f)) {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                Text(t("delivery.deliverTo"), style = Shop.type.lead)
                Text(prefs.district?.let(t::district) ?: t("delivery.chooseDistrict"), style = Shop.type.label, color = Colours.navyAction)
            }
            if (what != null) Text(what, style = Shop.type.small, color = Colours.inkSoft)
        }
        Icon(Icons.chevron, contentDescription = null, tint = Colours.inkFaint, modifier = Modifier.size(18.dp))
    }
    if (choosing) {
        DistrictSheet(
            chosen = prefs.district,
            onChoose = { _, district -> prefs.district = district; choosing = false },
            onClose = { choosing = false },
        )
    }
}
