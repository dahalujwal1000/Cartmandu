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
import com.cartmandu.shop.data.ProductDetail
import com.cartmandu.shop.data.Terms
import com.cartmandu.shop.rules.NoCash
import com.cartmandu.shop.rules.formatNpr
import com.cartmandu.shop.texts.cartProblem
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.parts.After
import com.cartmandu.shop.ui.parts.InLine
import com.cartmandu.shop.ui.parts.Note
import com.cartmandu.shop.ui.parts.SHORT_WAIT_MS
import com.cartmandu.shop.ui.parts.Tone
import com.cartmandu.shop.ui.parts.WayOut
import com.cartmandu.shop.ui.parts.WordButton
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

/** Why the buttons under it wait, or why the last tap on one did nothing. */
@Composable
fun InTheWay(model: ProductModel, product: ProductDetail?, offer: Offer?, go: Go, onCollect: () -> Unit) {
    val t = LocalTexts.current
    val error = model.adding.error
    if (error != null) {
        Note(t(cartProblem(error)), Tone.BAD)
        return
    }
    val district = model.delivery.district.orEmpty()
    val about = offer?.let { model.delivery.about(it.id) }
    if (product == null || about == Terms.ON_THEIR_WAY) {
        // One wait for the buyer, although the shop is asked twice.
        Checking(if (product == null) t("app.checkingProduct") else t("app.checkingDelivery", "district" to district))
        return
    }
    if (offer == null) return
    when (about) {
        Terms.NO_DISTRICT, Terms.CONFIRMED -> NoCash(model, product, offer, go, onCollect)
        else -> Column {
            Note(t("app.deliveryMissing", "district" to district), Tone.LOOK)
            // Without internet it asks by itself as soon as it can.
            if (!LocalShop.current.net.offline) WordButton(t("catalog.retry"), model::askForDelivery, InLine)
        }
    }
}

/** Before anybody types an address for nothing. */
@Composable
private fun NoCash(model: ProductModel, product: ProductDetail, offer: Offer, go: Go, onCollect: () -> Unit) {
    val t = LocalTexts.current
    val other = model.cashSeller(product)
    val district = model.delivery.district.orEmpty()
    val collect = t("checkout.pickup.collect") to onCollect
    fun buyFrom(seller: Offer) =
        t("app.buyFrom", "seller" to seller.sellerName, "price" to formatNpr(model.price(seller), t.language)) to { model.buyFrom(seller) }
    when (model.noCash(offer)) {
        null -> Unit
        NoCash.AREA -> if (other != null && model.noCash(other) == null) {
            WayOut(t("app.noCashSellerHere", "seller" to offer.sellerName, "district" to district), buyFrom(other), collect)
        } else {
            WayOut(t("app.noCashArea", "district" to district), collect)
        }
        NoCash.SELLER -> if (other != null) {
            WayOut(t("app.noCashSeller", "seller" to offer.sellerName), buyFrom(other))
        } else {
            val category = product.category
            val similar = t("categoryPage.everything", "name" to t.categoryName(category.nameEn, category.nameNe))
            WayOut(t("app.noCashAnybody"), similar to { go(Route.Products(category = category.slug)) })
        }
    }
}

@Composable
private fun Checking(words: String) = After(SHORT_WAIT_MS) {
    Text(
        words,
        Modifier.semantics { liveRegion = LiveRegionMode.Polite },
        style = Shop.type.lead,
        color = Colours.inkSoft,
    )
}
