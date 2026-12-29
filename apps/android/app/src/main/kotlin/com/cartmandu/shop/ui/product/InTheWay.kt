package com.cartmandu.shop.ui.product

import androidx.compose.foundation.layout.Column
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.data.Offer
import com.cartmandu.shop.data.Terms
import com.cartmandu.shop.texts.cartProblem
import com.cartmandu.shop.ui.parts.After
import com.cartmandu.shop.ui.parts.InLine
import com.cartmandu.shop.ui.parts.Note
import com.cartmandu.shop.ui.parts.SHORT_WAIT_MS
import com.cartmandu.shop.ui.parts.Tone
import com.cartmandu.shop.ui.parts.WordButton
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

/** Why the buttons under it wait, or why the last tap on one did nothing. */
@Composable
fun InTheWay(model: ProductModel, offer: Offer?) {
    val t = LocalTexts.current
    val error = model.adding.error
    if (error != null) Note(t(cartProblem(error)), Tone.BAD)
    if (error != null || offer == null) return
    val district = model.delivery.district.orEmpty()
    when (model.delivery.about(offer.id)) {
        Terms.NO_DISTRICT, Terms.CONFIRMED -> Unit
        Terms.ON_THEIR_WAY -> Checking(t("app.checkingDelivery", "district" to district))
        Terms.MISSING -> Column {
            Note(t("app.deliveryMissing", "district" to district), Tone.LOOK)
            // Without internet it asks by itself as soon as it can.
            if (!LocalShop.current.net.offline) WordButton(t("catalog.retry"), model::askForDelivery, InLine)
        }
    }
}

@Composable
private fun Checking(words: String) = After(SHORT_WAIT_MS.toLong()) {
    Text(
        words,
        Modifier.semantics { liveRegion = LiveRegionMode.Polite },
        style = Shop.type.lead,
        color = Colours.inkSoft,
    )
}
