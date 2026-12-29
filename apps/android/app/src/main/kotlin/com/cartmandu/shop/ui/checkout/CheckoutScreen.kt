package com.cartmandu.shop.ui.checkout

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.data.Cart
import com.cartmandu.shop.data.Load
import com.cartmandu.shop.data.PlacedOrder
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.Screen
import com.cartmandu.shop.ui.parts.EmptyState
import com.cartmandu.shop.ui.parts.FailedState
import com.cartmandu.shop.ui.parts.MainButton
import com.cartmandu.shop.ui.parts.SIDE
import com.cartmandu.shop.ui.parts.TitleBar
import com.cartmandu.shop.ui.parts.WaitingBox
import com.cartmandu.shop.ui.parts.WaitingNote
import com.cartmandu.shop.ui.parts.fitting
import com.cartmandu.shop.ui.step
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

/** Two steps on one screen: where it goes, then a last look. Back leads from the second to the first. */
@Composable
fun CheckoutScreen(model: CheckoutModel, go: Go, onBack: () -> Unit, onPlaced: (PlacedOrder) -> Unit) {
    val t = LocalTexts.current
    val quote = model.quote
    val back = {
        when {
            model.placed != null -> Unit // the next page is on its way
            quote != null -> model.backToAddress()
            else -> onBack()
        }
    }
    LaunchedEffect(model.user) { model.personIs(model.user) }
    LaunchedEffect(model.placed) { model.placed?.let(onPlaced) }
    BackHandler(enabled = quote != null, onBack = back)
    Screen({ TitleBar(t("checkout.title"), back) }, Modifier.imePadding()) {
        Steps(current = if (quote == null) 1 else 2)
        AnimatedContent(
            quote,
            Modifier.weight(1f),
            transitionSpec = { step(forward = targetState != null) },
            contentKey = { it != null },
        ) { priced -> if (priced == null) FirstStep(model, go) else ReviewStep(model, priced, go) }
    }
}

@Composable
private fun FirstStep(model: CheckoutModel, go: Go) {
    when (val cart = model.cart.state) {
        Load.Waiting -> Waiting()
        is Load.Failed -> FailedState(cart.error, model.cart::load)
        is Load.Ready -> if (cart.value.canCheckout) AddressStep(model, cart.value, go) else NotYet(cart.value, go)
    }
}

@Composable
private fun Steps(current: Int) {
    val t = LocalTexts.current
    val steps = listOf("checkout.steps.cart", "checkout.steps.delivery", "checkout.steps.review").map { t(it) }
    BoxWithConstraints(Modifier.fillMaxWidth().background(Colours.white).padding(horizontal = SIDE, vertical = 8.dp)) {
        val bold = Shop.type.smallBold.fitting(steps, maxWidth / steps.size - STEP_GAP)
        Row(horizontalArrangement = Arrangement.spacedBy(STEP_GAP)) {
            steps.forEachIndexed { i, words ->
                val colour = when {
                    i == current -> Colours.navyAction
                    i < current -> Colours.juniper
                    else -> Colours.rule
                }
                Column(Modifier.weight(1f).semantics(mergeDescendants = true) { selected = i == current }) {
                    HorizontalDivider(thickness = 3.dp, color = colour)
                    Text(
                        words,
                        style = if (i == current) bold else bold.copy(fontWeight = FontWeight.Normal),
                        color = if (i > current) Colours.inkSoft else colour,
                        modifier = Modifier.padding(top = 4.dp),
                    )
                }
            }
        }
    }
}

private val STEP_GAP = 8.dp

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
