package com.cartmandu.shop.ui.checkout

import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalContext
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.data.Quote
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.openWebsite
import com.cartmandu.shop.ui.parts.WayOut
import com.cartmandu.shop.ui.theme.LocalTexts

private val LESS_IN_THE_CART = setOf("high_order_value", "many_items")

/** The app takes cash only. Why that is not possible for this order, and what can change it. What the buyer
 *  has typed stays, wherever they go from here. */
@Composable
fun NoPayment(model: CheckoutModel, quote: Quote, go: Go, onCollect: () -> Unit) {
    val t = LocalTexts.current
    val context = LocalContext.current
    val shop = LocalShop.current
    val cash = model.cash
    val toCart = t("checkout.backToCart") to { go(Route.Cart) }
    // Only somebody with an account has the same cart there.
    val online = (t("app.payOnWebsite") to { openWebsite(context, shop.api.signInFor("/cart")) })
        .takeIf { model.user != null && quote.paymentOptions.any { it != cash && it.available } }
    val (why, steps) = when {
        cash?.reason == "cod_not_in_area" -> {
            val district = quote.address.pickupPoint?.district ?: quote.address.district
            t("app.noCashArea", "district" to district) to listOf(t("checkout.pickup.collect") to onCollect)
        }
        cash?.reason == "cod_not_offered" -> {
            val sellers = quote.shipments.filter { !it.codAvailable }.joinToString { it.sellerName }
            t("app.noCashSeller", "seller" to sellers) to listOf(toCart)
        }
        cash == null || cash.depositPaisa == 0L -> t("app.onlineOnly") to listOf(toCart)
        else -> {
            val reasons = cash.depositReasons.toSet()
            val change = listOfNotNull(
                (t("auth.login.submit") to { go(Route.SignIn()) }).takeIf { "guest_checkout" in reasons && model.user == null },
                (t("app.changeAddress") to model::backToAddress).takeIf { "incomplete_address" in reasons },
                toCart.takeIf { reasons.any { it in LESS_IN_THE_CART } },
            )
            t("app.depositOnly") to change.ifEmpty { listOf(toCart) }
        }
    }
    val hint = online?.let { " ${t("app.onWebsiteHint")}" }.orEmpty()
    WayOut(why + hint, *(steps + listOfNotNull(online)).toTypedArray())
}
