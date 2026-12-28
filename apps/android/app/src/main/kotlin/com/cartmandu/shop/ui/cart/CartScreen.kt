package com.cartmandu.shop.ui.cart

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.data.Cart
import com.cartmandu.shop.data.CartItem
import com.cartmandu.shop.data.Load
import com.cartmandu.shop.data.value
import com.cartmandu.shop.texts.cartProblem
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.home.onlyDifferent
import com.cartmandu.shop.ui.home.reason
import com.cartmandu.shop.ui.parts.ActionBar
import com.cartmandu.shop.ui.parts.AmountRow
import com.cartmandu.shop.ui.parts.EmptyState
import com.cartmandu.shop.ui.parts.FailedState
import com.cartmandu.shop.ui.parts.GAP
import com.cartmandu.shop.ui.parts.Gap
import com.cartmandu.shop.ui.parts.LocalBottomSpace
import com.cartmandu.shop.ui.parts.LocalNotices
import com.cartmandu.shop.ui.parts.LocalToTop
import com.cartmandu.shop.ui.parts.MainButton
import com.cartmandu.shop.ui.parts.Note
import com.cartmandu.shop.ui.parts.ProductCard
import com.cartmandu.shop.ui.parts.QuietButton
import com.cartmandu.shop.ui.parts.SIDE
import com.cartmandu.shop.ui.parts.SwipeRow
import com.cartmandu.shop.ui.parts.TickRow
import com.cartmandu.shop.ui.parts.Tile
import com.cartmandu.shop.ui.parts.TitleBar
import com.cartmandu.shop.ui.parts.Tone
import com.cartmandu.shop.ui.parts.WaitingBox
import com.cartmandu.shop.ui.parts.WaitingNote
import com.cartmandu.shop.ui.parts.aboveTabs
import com.cartmandu.shop.ui.parts.arriving
import com.cartmandu.shop.ui.parts.rememberArrival
import com.cartmandu.shop.ui.parts.rememberShown
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

/** A tab of its own; with [onBack] it was opened from a product. */
@Composable
fun CartScreen(model: CartModel, go: Go, onBack: (() -> Unit)? = null) {
    val t = LocalTexts.current
    val state = model.cart.state
    val count = state.value?.itemCount ?: 0
    val title = if (count > 0) "${t("cart.title")} ${t("cart.itemCount", "count" to count)}" else t("cart.title")
    val arrival = rememberArrival(state is Load.Waiting)
    Column(Modifier.fillMaxSize()) {
        TitleBar(title, onBack)
        when (state) {
            Load.Waiting -> Waiting()
            is Load.Failed -> FailedState(state.error, model.cart::load)
            is Load.Ready -> Contents(model, state.value, go, Modifier.weight(1f).arriving(arrival))
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun Contents(model: CartModel, cart: Cart, go: Go, modifier: Modifier) {
    val empty = cart.groups.isEmpty()
    val groups = rememberShown(cart.groups) { it.sellerId }
    val saved = rememberShown(cart.saved) { it.id }
    val list = rememberLazyListState()
    val toTop = LocalToTop.current
    val bar = if (empty) LocalBottomSpace.current else 0.dp
    val onRemoved = undo(model)
    LaunchedEffect(toTop, list) { toTop.collect { list.animateScrollToItem(0) } }
    PullToRefreshBox(model.cart.refreshing, model.cart::refresh, modifier.fillMaxWidth()) {
        LazyColumn(
            Modifier.fillMaxSize(),
            list,
            contentPadding = PaddingValues(SIDE, SIDE, SIDE, SIDE + bar),
        ) {
            // The space between them belongs to each of them, and goes when it goes.
            val apart = Modifier.padding(bottom = GAP)
            item(key = "all") { Gap(cart.items.size > 1) { TickAll(model, cart.items, apart) } }
            items(groups.all, key = { it.sellerId }) { group ->
                groups.Line(group) { SellerGroup(model, group, go, onRemoved, apart) }
            }
            if (empty) item(key = "empty") { Empty(model, go, suggest = cart.saved.isEmpty()) }
            item(key = "saved") { Gap(cart.saved.isNotEmpty()) { SavedList(model, saved, go, apart) } }
            if (!empty) item(key = "sum") { Sum(cart) }
        }
    }
    if (!empty) CheckoutBar(model, cart, go)
}

/** Says what is gone, and brings it back. */
@Composable
private fun undo(model: CartModel): (CartItem) -> Unit {
    val t = LocalTexts.current
    val notices = LocalNotices.current
    return { item ->
        notices.say(t("cart.removed"), t("cart.undo")) {
            model.putBack(item) { notices.say(t(cartProblem(it))) }
        }
    }
}

@Composable
private fun TickAll(model: CartModel, items: List<CartItem>, modifier: Modifier) {
    val all = items.all(model::ticked)
    Tile(modifier) {
        TickRow(
            LocalTexts.current("cart.selectAll", "n" to items.size),
            all,
            { model.tickAll(items, !all) },
            Modifier.padding(horizontal = 14.dp),
        )
    }
}

@Composable
private fun Sum(cart: Cart) {
    val t = LocalTexts.current
    Tile {
        Column(Modifier.padding(14.dp), Arrangement.spacedBy(8.dp)) {
            Text(t("cart.summary"), style = Shop.type.section)
            AmountRow(t("cart.subtotal"), cart.subtotalPaisa)
            AmountRow(t("cart.delivery"), cart.deliveryFeePaisa)
            HorizontalDivider(color = Colours.rule)
            AmountRow(t("shopUI.estimated"), cart.totalPaisa, strong = true)
            Text(t("cart.deliveryNote"), style = Shop.type.small, color = Colours.inkSoft)
        }
    }
}

/** Always in reach, above the tabs. It says what is missing when the cart can't be ordered yet. */
@Composable
private fun CheckoutBar(model: CartModel, cart: Cart, go: Go) {
    val t = LocalTexts.current
    val notices = LocalNotices.current
    val tabs = LocalBottomSpace.current
    val density = LocalDensity.current
    DisposableEffect(notices) { onDispose { notices.bar = 0.dp } }
    // Without tabs the bar stands where they would be, and the words are above it anyway.
    val high = Modifier.onSizeChanged { if (tabs > 0.dp) notices.bar = with(density) { it.height.toDp() } }
    Column(Modifier.aboveTabs().then(high)) {
        if (!cart.canCheckout && model.settled) {
            val none = cart.items.none { it.selected }
            Note(t(if (none) "cart.tickOne" else "cart.fixIssues"), Tone.LOOK, Modifier.padding(horizontal = SIDE, vertical = 8.dp))
        }
        ActionBar(
            t("shopUI.estimated"),
            cart.totalPaisa,
            t("cart.checkout"),
            { go(Route.Checkout) },
            enabled = cart.canCheckout && model.settled && !LocalShop.current.net.offline,
        )
    }
}

/** Two ways on, and products to start from. */
@Composable
private fun Empty(model: CartModel, go: Go, suggest: Boolean) {
    val t = LocalTexts.current
    LaunchedEffect(suggest) { if (suggest) model.popular.load() }
    Column {
        EmptyState(Icons.cart, t("cart.empty")) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                MainButton(t("cart.browse"), { go(Route.Products()) }, Modifier.fillMaxWidth())
                QuietButton(t("cart.deals"), { go(Route.Deals) }, Modifier.fillMaxWidth())
            }
        }
        val popular = model.popular.value.orEmpty()
        if (!suggest || popular.isEmpty()) return@Column
        val notes = onlyDifferent(popular.map { reason(it, t) })
        SwipeRow(t("home.popular"), popular.zip(notes), key = { it.first.product.id }) { (item, note), width ->
            ProductCard(item.product, width, note = note)
        }
    }
}

@Composable
private fun Waiting() {
    Column(Modifier.padding(SIDE), Arrangement.spacedBy(GAP)) {
        repeat(2) { WaitingBox(Modifier.fillMaxWidth().height(190.dp), Corners.card) }
        Box(Modifier.fillMaxWidth()) { WaitingNote() }
    }
}
