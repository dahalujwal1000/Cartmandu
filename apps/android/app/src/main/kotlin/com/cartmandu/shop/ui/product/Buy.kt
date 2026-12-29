package com.cartmandu.shop.ui.product

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.data.Cart
import com.cartmandu.shop.data.Offer
import com.cartmandu.shop.data.ProductDetail
import com.cartmandu.shop.rules.delivered
import com.cartmandu.shop.rules.fitsSale
import com.cartmandu.shop.rules.formatNpr
import com.cartmandu.shop.texts.Texts
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.parts.ButtonRow
import com.cartmandu.shop.ui.parts.LocalNotices
import com.cartmandu.shop.ui.parts.MainButton
import com.cartmandu.shop.ui.parts.QuietButton
import com.cartmandu.shop.ui.parts.SIDE
import com.cartmandu.shop.ui.parts.Stepper
import com.cartmandu.shop.ui.parts.outOfDateSoon
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

/** Always within reach of the thumb. While a size is missing, both buttons ask for it. Without a
 *  [product] it is still on its way. */
@Composable
fun BuyBar(product: ProductDetail?, model: ProductModel, go: Go, onChoiceMissing: () -> Unit) {
    val t = LocalTexts.current
    val touch = LocalHapticFeedback.current
    val notices = LocalNotices.current
    val best = product?.let { model.offers(it).best }
    val inStock = if (product == null) model.glimpse?.inStock != false else best != null
    val free = product != null && !model.adding.running && !LocalShop.current.net.offline

    fun buy(now: Boolean, collect: Boolean = false) {
        if (product == null) return
        if (model.needsChoice(product)) {
            touch.performHapticFeedback(HapticFeedbackType.Reject)
            model.askForChoice()
            onChoiceMissing()
            return
        }
        model.add(product, buyNow = now) { cart, offer ->
            touch.performHapticFeedback(HapticFeedbackType.Confirm)
            if (now) {
                go(if (cart.canCheckout) Route.Checkout(collect) else Route.CartNow)
            } else {
                notices.say(added(cart, offer, t), t("cart.view")) { go(Route.CartNow) }
            }
        }
    }

    Surface(color = Colours.white, shadowElevation = 8.dp) {
        Column(
            Modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = SIDE, vertical = 10.dp),
            Arrangement.spacedBy(8.dp),
        ) {
            InTheWay(model, product, best, go, onCollect = { buy(now = true, collect = true) })
            ButtonRow {
                if (inStock) {
                    val payable = best != null && model.sure(best) && model.noCash(best) == null
                    QuietButton(t("shopUI.buyNow"), { buy(now = true) }, it.weight(1f), enabled = free && payable)
                }
                MainButton(
                    t(if (inStock) "cart.add" else "catalog.outOfStock"),
                    { buy(now = false) },
                    it.weight(1f),
                    enabled = inStock && free,
                )
            }
        }
    }
}

/** How many the cart holds now, when that is more than one. */
private fun added(cart: Cart, offer: Offer, t: Texts): String {
    val count = cart.items.firstOrNull { it.offerId == offer.id }?.quantity ?: 1
    return if (count > 1) t("cart.addedTotal", "n" to count) else t("cart.added")
}

/** How many to buy, and what that costs at the door. */
@Composable
fun HowMany(product: ProductDetail, model: ProductModel, offer: Offer) {
    val t = LocalTexts.current
    val quantity = model.quantity(product)
    Column(Modifier.padding(horizontal = 14.dp, vertical = 8.dp), Arrangement.spacedBy(6.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Column(Modifier.weight(1f)) {
                Text(t("cart.quantityLabel"), style = Shop.type.label)
                if (!model.needsChoice(product)) {
                    Text(t("catalog.inStock", "count" to offer.stock), style = Shop.type.small, color = Colours.inkSoft)
                }
            }
            Stepper(quantity, model.most(product), model::want)
        }
        if (quantity > 1) {
            val total = delivered(offer, model.delivery[offer.id], quantity)
            val which = if (model.delivery.district == null) "catalog.withLocalDelivery" else "catalog.withDelivery"
            Text(
                "${formatNpr(total, t.language)} ${t(which)}",
                Modifier.outOfDateSoon(!model.delivery.known(offer.id)),
                style = Shop.type.label,
            )
        }
        if (offer.sale != null && !fitsSale(offer, quantity)) {
            Text(
                t("sale.tooMany", "n" to quantity, "price" to formatNpr(offer.pricePaisa, t.language)),
                style = Shop.type.lead,
                color = Colours.goldInk,
            )
        }
    }
}
