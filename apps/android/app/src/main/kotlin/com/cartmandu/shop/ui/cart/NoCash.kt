package com.cartmandu.shop.ui.cart

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.cartmandu.shop.data.Cart
import com.cartmandu.shop.data.CartItem
import com.cartmandu.shop.rules.NoCash
import com.cartmandu.shop.rules.Parcel
import com.cartmandu.shop.rules.noCash
import com.cartmandu.shop.rules.ordered
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.parts.WayOut
import com.cartmandu.shop.ui.theme.LocalTexts

private val Cart.neverForCash: CartItem? get() = items.ordered.firstOrNull { !it.codAvailable }

/** What the buyer orders can only be paid at the door, all of it. */
fun noCash(cart: Cart, parcels: Map<String, Parcel>?): NoCash? =
    noCash(cart.neverForCash == null, parcels?.values?.all { it.cash })

/** Before anybody types an address for nothing. */
@Composable
fun NoCashNote(cart: Cart, why: NoCash, district: String, go: Go, modifier: Modifier) {
    val t = LocalTexts.current
    val refused = cart.neverForCash
    if (why == NoCash.AREA || refused == null) {
        val collect = t("checkout.pickup.collect") to { go(Route.Checkout(collect = true)) }
        WayOut(t("app.noCashArea", "district" to district), collect, modifier = modifier)
    } else {
        val name = t.productName(refused.nameEn, refused.nameNe)
        val others = t("app.otherSellers") to { go(Route.Product(refused.productSlug)) }
        WayOut(t("app.noCashItem", "name" to name), others, modifier = modifier)
    }
}
