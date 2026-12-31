package com.cartmandu.shop.ui.orders

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.data.Load
import com.cartmandu.shop.data.OrderDetail
import com.cartmandu.shop.data.Refused
import com.cartmandu.shop.data.value
import com.cartmandu.shop.rules.OrderStatus
import com.cartmandu.shop.rules.formatDateTime
import com.cartmandu.shop.rules.formatTime
import com.cartmandu.shop.texts.cartProblem
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.Screen
import com.cartmandu.shop.ui.openWebsite
import com.cartmandu.shop.ui.parts.EmptyState
import com.cartmandu.shop.ui.parts.FailedState
import com.cartmandu.shop.ui.parts.Field
import com.cartmandu.shop.ui.parts.GAP
import com.cartmandu.shop.ui.parts.InLine
import com.cartmandu.shop.ui.parts.LocalNotices
import com.cartmandu.shop.ui.parts.MainButton
import com.cartmandu.shop.ui.parts.Note
import com.cartmandu.shop.ui.parts.Part
import com.cartmandu.shop.ui.parts.QuietButton
import com.cartmandu.shop.ui.parts.SIDE
import com.cartmandu.shop.ui.parts.Sheet
import com.cartmandu.shop.ui.parts.TitleBar
import com.cartmandu.shop.ui.parts.Tone
import com.cartmandu.shop.ui.parts.WaitingBox
import com.cartmandu.shop.ui.parts.WaitingNote
import com.cartmandu.shop.ui.parts.WhenBackOnline
import com.cartmandu.shop.ui.parts.WhileShown
import com.cartmandu.shop.ui.parts.WordButton
import com.cartmandu.shop.ui.parts.aboveTabs
import com.cartmandu.shop.ui.parts.arriving
import com.cartmandu.shop.ui.parts.keys
import com.cartmandu.shop.ui.parts.rememberArrival
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

private const val MOST_LETTERS = 300

/** One order, and everything that can be done with it. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun OrderScreen(model: OrderModel, go: Go, onBack: () -> Unit) {
    val t = LocalTexts.current
    val state = model.order.state
    val arrival = rememberArrival(state is Load.Waiting)
    WhileShown(model) { model.follow() }
    WhenBackOnline(model.order::refresh)
    Screen({ TitleBar(state.value?.let { t("orders.number", "number" to it.number) } ?: t("orders.nav"), onBack) }) {
        when (state) {
            Load.Waiting -> Waiting()
            is Load.Failed -> Failed(state, model, go)
            is Load.Ready -> PullToRefreshBox(
                model.order.refreshing,
                model.order::refresh,
                Modifier.weight(1f).aboveTabs().arriving(arrival),
            ) {
                Column(
                    Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(SIDE),
                    Arrangement.spacedBy(GAP),
                ) { Order(model, state.value, go) }
            }
        }
    }
    AfterBuyAgain(model.buyAgain, go)
}

@Composable
private fun Order(model: OrderModel, order: OrderDetail, go: Go) {
    val t = LocalTexts.current
    var cancelling by rememberSaveable { mutableStateOf(false) }
    PlacedLine(order.status, order.collected, order.placedAt)
    WordButton(t("orders.copyNumber", "number" to order.number), rememberCopy(order.number), InLine)
    if (order.status == OrderStatus.TO_PAY) ToPay(order)
    if (order.status == OrderStatus.AT_DOOR) DoorPanel(model, order)
    if (order.status in OrderStatus.CLOSED) Closed(order) else Progress(order)
    if (order.status in OrderStatus.FINISHED) {
        MainButton(
            t("orders.buyAgain.button"),
            { model.buyAgain.start(order.id, order.number) },
            Modifier.fillMaxWidth(),
            enabled = !model.buyAgain.task.running && !LocalShop.current.net.offline,
        )
    }
    Items(order, go)
    AfterDelivery(model, order)
    Sums(order)
    Destination(order)
    if (order.isGift) Part(t("orders.gift.heading")) { Text(order.giftMessage ?: t("orders.gift.noMessage"), style = Shop.type.body) }
    History(order.events.map { Happened(it.status, it.at, it.by, it.reason) }, order.collected)
    Papers(order, go)
    if (order.canCancel) QuietButton(t("orders.cancel"), { cancelling = true }, Modifier.fillMaxWidth())
    if (cancelling) CancelSheet(model) { cancelling = false }
}

/** How it stands, since when it is an order, and who sends it, unless the page says that elsewhere. */
@Composable
fun PlacedLine(status: String, pickup: Boolean?, placedAt: String, seller: String? = null) {
    val t = LocalTexts.current
    val date = t("orders.placedOn", "date" to formatDateTime(placedAt, t.language, bs = true))
    val from = seller?.let { t("orders.from", "seller" to it) }
    FlowRow(
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
        itemVerticalAlignment = Alignment.CenterVertically,
    ) {
        StatusBadge(status, pickup)
        Text(listOfNotNull(date, from).joinToString(" · "), style = Shop.type.small, color = Colours.inkSoft)
    }
}

/** Placed on the website: the app takes no payments. */
@Composable
private fun ToPay(order: OrderDetail) {
    val t = LocalTexts.current
    val context = LocalContext.current
    val shop = LocalShop.current
    val due = order.paymentDue
    Part(t("orders.pay.title")) {
        if (due == null) {
            Text(t("orders.pay.over"), style = Shop.type.body)
            return@Part
        }
        val time = formatTime(due.payBy, t.language)
        Text(t("orders.pay.beforeBack", "method" to paidWith(due.method, t), "time" to time), style = Shop.type.body)
        val page = "/orders/${order.id}"
        MainButton(t("app.website"), { openWebsite(context, shop.api.signInFor(page)) }, Modifier.fillMaxWidth())
        Text(t("app.onWebsiteHint"), style = Shop.type.small, color = Colours.inkSoft)
    }
}

/** Cancelled or refunded: why, if the seller did not send it, and where the money is. */
@Composable
private fun Closed(order: OrderDetail) {
    val t = LocalTexts.current
    Part(whyNotSent(order, t)) {
        Text(moneyBack(order, t), style = Shop.type.body)
        if (order.cashRefundPaisa > 0) CashBack(order.cashRefundPaisa)
    }
}

/** Asks once more, because a cancelled order does not come back. */
@Composable
private fun CancelSheet(model: OrderModel, onClose: () -> Unit) {
    val t = LocalTexts.current
    val notices = LocalNotices.current
    var reason by rememberSaveable { mutableStateOf("") }
    val task = model.cancelling
    Sheet(t("orders.cancelConfirm"), onClose) {
        Column(
            Modifier.verticalScroll(rememberScrollState()).padding(start = 20.dp, end = 20.dp, bottom = 16.dp),
            Arrangement.spacedBy(10.dp),
        ) {
            Field(t("orders.cancelReason"), reason, { reason = it.take(MOST_LETTERS) }, keyboard = keys(done = true))
            task.error?.let { Note(t(cartProblem(it)), Tone.BAD) }
            MainButton(
                t("orders.cancelYes"),
                { model.cancel(reason) { onClose(); notices.say(t("orders.cancelled")) } },
                Modifier.fillMaxWidth(),
                enabled = !task.running,
            )
            QuietButton(t("orders.cancelNo"), onClose, Modifier.fillMaxWidth())
        }
    }
}

@Composable
private fun Failed(state: Load.Failed, model: OrderModel, go: Go) {
    val t = LocalTexts.current
    if ((state.error as? Refused)?.code != "order_not_found") {
        FailedState(state.error, { model.order.load() })
        return
    }
    val guest = LocalShop.current.session.user == null
    EmptyState(Icons.box, t("orders.errors.notFound"), hint = if (guest) t("orders.guestSignIn") else null) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            if (guest) MainButton(t("auth.login.submit"), { go(Route.SignIn()) }, Modifier.fillMaxWidth())
            QuietButton(t("orders.back"), { go(Route.Orders) }, Modifier.fillMaxWidth())
            QuietButton(t("track.link"), { go(Route.Track) }, Modifier.fillMaxWidth())
        }
    }
}

@Composable
private fun Waiting() {
    Column(Modifier.padding(SIDE), Arrangement.spacedBy(GAP)) {
        WaitingBox(Modifier.fillMaxWidth().height(28.dp))
        WaitingBox(Modifier.fillMaxWidth().height(170.dp), Corners.card)
        WaitingBox(Modifier.fillMaxWidth().height(110.dp), Corners.card)
        WaitingNote()
    }
}
