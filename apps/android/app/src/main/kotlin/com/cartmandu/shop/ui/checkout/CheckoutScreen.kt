package com.cartmandu.shop.ui.checkout

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.data.Cart
import com.cartmandu.shop.data.Load
import com.cartmandu.shop.data.PlacedOrder
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.parts.EmptyState
import com.cartmandu.shop.ui.parts.FailedState
import com.cartmandu.shop.ui.parts.MainButton
import com.cartmandu.shop.ui.parts.SIDE
import com.cartmandu.shop.ui.parts.TitleBar
import com.cartmandu.shop.ui.parts.WaitingBox
import com.cartmandu.shop.ui.parts.WaitingNote
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

/** Two steps on one screen: where it goes, then a last look. Back leads from the second to the first. */
@Composable
fun CheckoutScreen(model: CheckoutModel, go: Go, onBack: () -> Unit, onPlaced: (PlacedOrder) -> Unit) {
    val t = LocalTexts.current
    val quote = model.quote
    val back = { if (quote != null) model.backToAddress() else onBack() }
    LaunchedEffect(model.user) { model.personIs(model.user) }
    LaunchedEffect(model.placed) { model.placed?.let(onPlaced) }
    BackHandler(enabled = quote != null, onBack = back)
    Column(Modifier.fillMaxSize().imePadding()) {
        TitleBar(t("checkout.title"), back)
        Steps(current = if (quote == null) 1 else 2)
        when (val cart = model.cart.state) {
            Load.Waiting -> Waiting()
            is Load.Failed -> FailedState(cart.error, model.cart::load)
            is Load.Ready -> when {
                // The cart is empty once the order is placed; the next screen is on its way.
                model.placed != null -> Waiting()
                quote != null -> ReviewStep(model, quote, cart.value, go)
                !cart.value.canCheckout -> NotYet(cart.value, go)
                else -> AddressStep(model, cart.value, go)
            }
        }
    }
}

@Composable
private fun Steps(current: Int) {
    val t = LocalTexts.current
    val steps = listOf("checkout.steps.cart", "checkout.steps.delivery", "checkout.steps.review")
    Row(Modifier.fillMaxWidth().background(Colours.white).padding(horizontal = SIDE, vertical = 8.dp), Arrangement.spacedBy(8.dp)) {
        steps.forEachIndexed { i, words ->
            val colour = when {
                i == current -> Colours.navyAction
                i < current -> Colours.juniper
                else -> Colours.rule
            }
            Column(Modifier.weight(1f).semantics(mergeDescendants = true) { selected = i == current }) {
                HorizontalDivider(thickness = 3.dp, color = colour)
                Text(
                    t(words),
                    style = if (i == current) Shop.type.smallBold else Shop.type.small,
                    color = if (i > current) Colours.inkSoft else colour,
                    modifier = Modifier.padding(top = 4.dp),
                )
            }
        }
    }
}

/** An empty cart, or one that needs a look first. */
@Composable
private fun NotYet(cart: Cart, go: Go) {
    val t = LocalTexts.current
    val part = if (cart.groups.isEmpty()) "checkout.nothing" else "checkout.notReady"
    EmptyState(Icons.cart, t("$part.title"), hint = t("$part.hint")) {
        MainButton(t("checkout.backToCart"), { go(Route.Cart) })
    }
}

@Composable
private fun Waiting() {
    Column(Modifier.padding(SIDE), Arrangement.spacedBy(12.dp)) {
        repeat(3) { WaitingBox(Modifier.fillMaxWidth().height(110.dp)) }
        WaitingNote()
    }
}
