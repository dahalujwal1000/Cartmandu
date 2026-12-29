package com.cartmandu.shop.ui.orders

import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.data.Load
import com.cartmandu.shop.data.OrderSummary
import com.cartmandu.shop.rules.OrderStatus
import com.cartmandu.shop.rules.formatDateTime
import com.cartmandu.shop.rules.formatNpr
import com.cartmandu.shop.rules.formatTime
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.Screen
import com.cartmandu.shop.ui.opens
import com.cartmandu.shop.ui.parts.Chip
import com.cartmandu.shop.ui.parts.ChoiceSheet
import com.cartmandu.shop.ui.parts.EmptyState
import com.cartmandu.shop.ui.parts.FailedState
import com.cartmandu.shop.ui.parts.Field
import com.cartmandu.shop.ui.parts.GAP
import com.cartmandu.shop.ui.parts.LocalBottomSpace
import com.cartmandu.shop.ui.parts.LocalToTop
import com.cartmandu.shop.ui.parts.MainButton
import com.cartmandu.shop.ui.parts.Photo
import com.cartmandu.shop.ui.parts.QuietButton
import com.cartmandu.shop.ui.parts.SIDE
import com.cartmandu.shop.ui.parts.Tile
import com.cartmandu.shop.ui.parts.TitleBar
import com.cartmandu.shop.ui.parts.WaitingBox
import com.cartmandu.shop.ui.parts.WaitingNote
import com.cartmandu.shop.ui.parts.WhenBackOnline
import com.cartmandu.shop.ui.parts.WhileShown
import com.cartmandu.shop.ui.parts.WordButton
import com.cartmandu.shop.ui.parts.arriving
import com.cartmandu.shop.ui.parts.gives
import com.cartmandu.shop.ui.parts.keys
import com.cartmandu.shop.ui.parts.listEnd
import com.cartmandu.shop.ui.parts.outOfMargin
import com.cartmandu.shop.ui.parts.rememberArrival
import com.cartmandu.shop.ui.parts.rememberListPlace
import com.cartmandu.shop.ui.parts.rememberTouch
import com.cartmandu.shop.ui.rememberOpening
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

private const val WAITING_ROWS = 3
private const val PALE = 0.5f

/** One tap each. What is asked for less often is behind "More". */
private val USUAL = listOf(null, OrderStatus.SHIPPED, OrderStatus.DELIVERED, OrderStatus.RETURNING, OrderStatus.CANCELLED)

/** A buyer's orders, or those that a guest placed with this phone. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun OrdersScreen(model: OrdersModel, go: Go) {
    val t = LocalTexts.current
    val guest = LocalShop.current.session.user == null
    val list = rememberListPlace(model.orders.whole)
    val toTop = LocalToTop.current
    val old = model.orders.outdated
    val arrival = rememberArrival(model.orders.state is Load.Waiting || old)
    WhileShown(model) { model.follow() }
    LaunchedEffect(toTop, list) { toTop.collect { list.animateScrollToItem(0) } }
    Screen({ TitleBar(t(if (guest) "orders.guestTitle" else "orders.title")) }) {
        WhenBackOnline(model.orders::lookAgain)
        PullToRefreshBox(model.orders.refreshing, { model.orders.load(keep = true) }, Modifier.weight(1f)) {
            LazyColumn(
                Modifier.fillMaxSize(),
                list,
                contentPadding = PaddingValues(SIDE, SIDE, SIDE, SIDE + LocalBottomSpace.current),
                verticalArrangement = Arrangement.spacedBy(GAP),
            ) {
                if (model.searchable) item(key = "search") { Search(model) }
                when (val state = model.orders.state) {
                    Load.Waiting -> item(key = "waiting") { Waiting() }
                    is Load.Failed -> item(key = "failed") { FailedState(state.error, { model.orders.load() }) }
                    is Load.Ready -> {
                        val rows = model.rows
                        if (model.filtering) item(key = "found") { Found(rows.size) }
                        if (rows.isEmpty() && !model.filtering) item(key = "empty") { Empty(guest, go) }
                        items(rows, key = { it.id }) {
                            val look = if (old) Modifier.alpha(PALE) else Modifier.arriving(arrival)
                            OrderRow(it, model.buyAgain, go, look)
                        }
                        listEnd(model.orders)
                        if (guest && rows.isNotEmpty()) item(key = "guest") { GuestNote(go) }
                    }
                }
            }
        }
    }
    AfterBuyAgain(model.buyAgain, go)
}

@Composable
private fun Search(model: OrdersModel) {
    val t = LocalTexts.current
    var choosing by rememberSaveable { mutableStateOf(false) }
    fun words(status: String?) = if (status == null) t("app.allOrders") else t("orders.status.$status")
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Field(t("shopUI.orders"), model.search, model::type, keyboard = keys(done = true))
        Row(
            Modifier.outOfMargin(SIDE).horizontalScroll(rememberScrollState()).padding(horizontal = SIDE),
            Arrangement.spacedBy(8.dp),
        ) {
            for (status in USUAL) Chip(words(status), { model.choose(status) }, selected = status == model.status)
            val other = model.status !in USUAL
            Chip(if (other) words(model.status) else t("app.moreOrders"), { choosing = true }, selected = other, icon = Icons.filter)
        }
    }
    if (choosing) {
        ChoiceSheet(
            title = t("shopUI.state"),
            options = (listOf(null) + OrderStatus.ALL).map { it to words(it) },
            chosen = model.status,
            onChoose = { model.choose(it); choosing = false },
            onClose = { choosing = false },
        )
    }
}

@Composable
private fun Found(count: Int) {
    Text(
        LocalTexts.current("shopUI.found", "count" to count),
        style = Shop.type.lead,
        color = Colours.inkSoft,
        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
    )
}

/** The whole box opens the order. */
@Composable
private fun OrderRow(order: OrderSummary, again: BuyAgain, go: Go, modifier: Modifier) {
    val t = LocalTexts.current
    val opening = rememberOpening()
    val open = { opening { go(Route.Order(order.id)) } }
    val touch = rememberTouch()
    val tap = modifier.opens(opening).gives(touch).clip(Corners.card)
        .clickable(touch, LocalIndication.current, role = Role.Button, onClickLabel = t("orders.view"), onClick = open)
    Tile(tap) {
        Row(Modifier.padding(12.dp), Arrangement.spacedBy(12.dp)) {
            Photo(order.firstItem?.image, Modifier.size(72.dp).clip(Corners.small))
            Column(Modifier.weight(1f), Arrangement.spacedBy(3.dp)) {
                StatusBadge(order.status)
                val name = order.firstItem?.let { t.productName(it.nameEn, it.nameNe) }
                val more = if (order.itemCount > 1) t("orders.items", "count" to order.itemCount) else null
                Text(
                    listOfNotNull(name, more).joinToString(" · "),
                    style = Shop.type.bodyBold,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(t("orders.number", "number" to order.number), style = Shop.type.label)
                val placed = t("orders.placedOn", "date" to formatDateTime(order.placedAt, t.language))
                Text("$placed · ${t("orders.from", "seller" to order.sellerName)}", style = Shop.type.small, color = Colours.inkSoft)
                order.paymentDue?.let {
                    val time = formatTime(it.payBy, t.language)
                    Text(
                        t("orders.pay.before", "method" to paidWith(it.method, t), "time" to time),
                        style = Shop.type.label,
                        color = Colours.goldInk,
                    )
                }
            }
        }
        HorizontalDivider(color = Colours.rule)
        Row(
            Modifier.fillMaxWidth().heightIn(min = 48.dp).padding(start = 12.dp, end = 4.dp),
            Arrangement.SpaceBetween,
            Alignment.CenterVertically,
        ) {
            Text(formatNpr(order.totalPaisa, t.language), style = Shop.type.price)
            if (order.status in OrderStatus.FINISHED) {
                WordButton(
                    t("orders.buyAgain.button"), { again.start(order.id, order.number) },
                    enabled =
                        !again.task.running && !LocalShop.current.net.offline
                )
            } else {
                WordButton(t(if (order.status in OrderStatus.TRACKED) "home.yours.track" else "orders.view"), open)
            }
        }
    }
}

@Composable
private fun GuestNote(go: Go) {
    val t = LocalTexts.current
    Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.fillMaxWidth()) {
        Text(t("orders.guestElsewhere"), style = Shop.type.lead, color = Colours.inkSoft)
        WordButton(t("track.link"), { go(Route.Track) })
    }
}

@Composable
private fun Empty(guest: Boolean, go: Go) {
    val t = LocalTexts.current
    EmptyState(
        Icons.box,
        t(if (guest) "orders.guestEmpty" else "orders.empty"),
        hint = if (guest) "${t("orders.guestSignIn")} ${t("orders.guestElsewhere")}" else null,
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            MainButton(t("orders.startShopping"), { go(Route.Home) }, Modifier.fillMaxWidth())
            if (!guest) return@Column
            QuietButton(t("auth.login.submit"), { go(Route.SignIn()) }, Modifier.fillMaxWidth())
            QuietButton(t("track.link"), { go(Route.Track) }, Modifier.fillMaxWidth())
        }
    }
}

@Composable
private fun Waiting() {
    Column(verticalArrangement = Arrangement.spacedBy(GAP)) {
        repeat(WAITING_ROWS) { WaitingBox(Modifier.fillMaxWidth().height(152.dp), Corners.card) }
        WaitingNote()
    }
}
