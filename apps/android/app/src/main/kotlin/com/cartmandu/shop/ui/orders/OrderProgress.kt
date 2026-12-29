package com.cartmandu.shop.ui.orders

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.data.ExpectedDays
import com.cartmandu.shop.data.OrderDetail
import com.cartmandu.shop.rules.CASH_ON_DELIVERY
import com.cartmandu.shop.rules.OrderStatus
import com.cartmandu.shop.rules.OrderThread
import com.cartmandu.shop.rules.formatDay
import com.cartmandu.shop.rules.formatNpr
import com.cartmandu.shop.rules.kathmanduToday
import com.cartmandu.shop.rules.threadOf
import com.cartmandu.shop.ui.ARRIVE_MS
import com.cartmandu.shop.ui.parts.Note
import com.cartmandu.shop.ui.parts.Part
import com.cartmandu.shop.ui.parts.Tone
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

private const val FILL_MS = 350

/** The longest word under a knot needs this much, more when the phone's letters are larger. */
private val KNOT_LEAST = 68.dp
private val KNOT_HEIGHT = 24.dp

private val TONES = mapOf(
    OrderStatus.PAID to (Colours.goldWash to Colours.goldInk),
    OrderStatus.TO_PAY to (Colours.goldWash to Colours.goldInk),
    OrderStatus.FAILED to (Colours.goldWash to Colours.goldInk),
    OrderStatus.RETURNING to (Colours.goldWash to Colours.goldInk),
    OrderStatus.DISPUTED to (Colours.goldWash to Colours.goldInk),
    OrderStatus.DELIVERED to (Colours.juniperWash to Colours.juniperInk),
    OrderStatus.CANCELLED to (Colours.creamShade to Colours.inkSoft),
    OrderStatus.REFUNDED to (Colours.creamShade to Colours.inkSoft),
)

/** Where the order is, in a word or two. [pickup]: the buyer collects it, or null if nobody says. */
@Composable
fun StatusBadge(status: String, pickup: Boolean?, modifier: Modifier = Modifier) {
    val (ground, ink) = TONES[status] ?: (Colours.navyWash to Colours.navyAction)
    Text(
        LocalTexts.current.handover(pickup, "orders.status.$status"),
        style = Shop.type.smallBold,
        color = ink,
        modifier = modifier.background(ground, Corners.pill).padding(horizontal = 10.dp, vertical = 3.dp),
    )
}

/** The shop's golden thread, with a knot for every step. It fills up to where the order [number] is,
 *  from where the buyer saw it last: when nothing is new, nothing moves. */
@Composable
fun Thread(thread: OrderThread, number: String, pickup: Boolean?) {
    val prefs = LocalShop.current.prefs
    val now = thread.current.coerceAtLeast(0)
    val reached = remember(number) { Animatable((prefs.lastStep(number) ?: 0).coerceAtMost(now).toFloat()) }
    LaunchedEffect(number, now) {
        prefs.sawStep(number, now)
        reached.animateTo(now.toFloat(), tween(FILL_MS, delayMillis = ARRIVE_MS)) // first the page comes in
    }
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        val knot = maxWidth / thread.steps.size
        if (knot < KNOT_LEAST * LocalDensity.current.fontScale) {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                for (i in thread.steps.indices) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Canvas(Modifier.size(KNOT_HEIGHT)) { knot(center, thread, i) }
                        StepWords(thread, i, pickup)
                    }
                }
            }
            return@BoxWithConstraints
        }
        Column {
            Canvas(Modifier.fillMaxWidth().height(KNOT_HEIGHT)) {
                val part = size.width / thread.steps.size
                fun at(step: Float) = Offset(part * (step + 0.5f), center.y)
                val thick = 2.dp.toPx()
                drawLine(Colours.rule, at(0f), at(thread.steps.lastIndex.toFloat()), thick)
                if (thread.current > 0) drawLine(Colours.gold, at(0f), at(reached.value), thick)
                for (i in thread.steps.indices) knot(at(i.toFloat()), thread, i)
            }
            Row {
                for (i in thread.steps.indices) {
                    StepWords(thread, i, pickup, Modifier.weight(1f).padding(horizontal = 2.dp), TextAlign.Center)
                }
            }
        }
    }
}

private fun DrawScope.knot(at: Offset, thread: OrderThread, step: Int) {
    val radius = 7.dp.toPx()
    if (step == thread.current) drawCircle(Colours.gold.copy(alpha = 0.28f), 12.dp.toPx(), at)
    if (step <= thread.current) {
        drawCircle(Colours.gold, radius, at)
    } else {
        drawCircle(Colours.white, radius, at)
        drawCircle(Colours.border.copy(alpha = 0.55f), radius, at, style = Stroke(2.dp.toPx()))
    }
}

@Composable
private fun StepWords(
    thread: OrderThread,
    step: Int,
    pickup: Boolean?,
    modifier: Modifier = Modifier,
    align: TextAlign = TextAlign.Start,
) {
    val t = LocalTexts.current
    val done = step <= thread.current
    val words = t.handover(pickup, thread.steps[step].words)
    val state = if (step == thread.current) {
        "now"
    } else if (done) {
        "done"
    } else {
        "next"
    }
    val spoken = "${t("home.yours.state.$state")} $words"
    Text(
        words,
        style = if (done) Shop.type.smallBold else Shop.type.small,
        color = if (done) Colours.ink else Colours.inkSoft,
        textAlign = align,
        modifier = modifier.clearAndSetSemantics { contentDescription = spoken },
    )
}

/** The thread, when the order comes, and where the buyer's money is. */
@Composable
fun Progress(order: OrderDetail) {
    val t = LocalTexts.current
    val onItsWay = order.status in OrderStatus.ON_ITS_WAY
    Part(title = null) {
        Thread(threadOf(order.status, order.events.map { it.status }, order.paymentMethod), order.number, order.collected)
        val money = moneyLine(order)
        if (!onItsWay && money == null) return@Part
        HorizontalDivider(color = Colours.rule)
        val gaveBack = order.doorProblem?.takeIf { order.status == OrderStatus.FAILED }
        if (gaveBack != null) {
            Text(t("orders.door.gaveBack", "problem" to t("orders.after.reason.${gaveBack.problem}")), style = Shop.type.label)
        }
        if (onItsWay) Arrival(order.arriving(), order.canCancel)
        if (money != null) Text(money.first, style = Shop.type.lead, color = money.second)
        ShipPromise(order)
        if (onItsWay && order.deliveryCodeOnPage) Text(t.handover(order.collected, "orders.code.comesHere"), style = Shop.type.lead)
    }
}

/** Where the money is, only for states in which that is certain. Unpaid, returned and reported
 *  orders say nothing. */
@Composable
private fun moneyLine(order: OrderDetail) = LocalTexts.current.let { t ->
    val cash = order.paymentMethod == CASH_ON_DELIVERY
    val held = order.status == OrderStatus.AT_DOOR || order.status in OrderStatus.ON_ITS_WAY - OrderStatus.PLACED
    when {
        order.status == OrderStatus.DELIVERED -> t("orders.moneyReleased") to Colours.juniper
        !cash && held -> t("orders.heldNote") to Colours.goldInk
        cash && order.status in OrderStatus.ON_ITS_WAY ->
            t.handover(
                order.collected, "orders.cashOnArrival", "amount" to formatNpr(order.totalPaisa - order.depositPaisa, t.language),
            ) to Colours.ink
        else -> null
    }
}

/** The days an order is expected on: the promised ones, and those [now] that it leaves too late for them,
 *  or left too late: the [status] says which. [pickup]: at the counter, or null if nobody says. */
data class Arriving(
    val earliest: String,
    val latest: String,
    val pickup: Boolean?,
    val now: ExpectedDays? = null,
    val status: String = OrderStatus.PLACED,
)

/** When it should come or, after the last promised day, that it is late. */
@Composable
fun Arrival(days: Arriving, canCancel: Boolean = false) {
    val t = LocalTexts.current
    fun day(iso: String) = formatDay(iso, t.language, bs = true)
    fun between(first: String, last: String, words: String) = if (first == last) {
        t.handover(days.pickup, "${words}On", "date" to day(first))
    } else {
        t.handover(days.pickup, words, "from" to day(first), "to" to day(last))
    }
    val now = days.now?.let { between(it.earliestDate, it.latestDate, "orders.expectedNow") }
    // Both are days in Nepal as "2026-12-27", so the order of the letters is the order of the days.
    if (days.latest < kathmanduToday().toString()) {
        val said = listOfNotNull(
            t("orders.late", "date" to day(days.latest)),
            now?.let { "$it." },
            if (canCancel) t("orders.lateCancel") else null,
        )
        Note(said.joinToString(" "), Tone.LOOK)
        return
    }
    Text(now ?: between(days.earliest, days.latest, "orders.expected"), style = Shop.type.label)
    if (now != null) Text(t(whyLater(days.status)), style = Shop.type.lead)
}

private fun whyLater(status: String) = when (status) {
    OrderStatus.SHIPPED -> "orders.movedSent"
    OrderStatus.FAILED -> "orders.movedAgain"
    else -> "orders.movedWaiting"
}

private fun OrderDetail.arriving() =
    Arriving(earliestDate, latestDate, collected, expectedNow, status)

/** Until the parcel leaves: the seller's last day to send it, and what the buyer gets back if they
 *  let it pass (ADR 0041). After that day the order is being closed, and nothing is said. */
@Composable
private fun ShipPromise(order: OrderDetail) {
    val t = LocalTexts.current
    val by = order.shipBy ?: return
    if (by < kathmanduToday().toString()) return
    val until = if (order.status == OrderStatus.FAILED) "orders.shipBy.again" else "orders.shipBy.first"
    val back = when {
        order.paymentMethod != CASH_ON_DELIVERY -> "orders.shipBy.paid"
        order.depositPaisa > 0 -> "orders.shipBy.deposit"
        else -> "orders.shipBy.cash"
    }
    // A parcel that leaves on the last promised day can't be there on it.
    val comesLater = order.status != OrderStatus.FAILED && order.expectedNow == null && by >= order.latestDate
    val said = listOfNotNull(
        t(until, "date" to formatDay(by, t.language, bs = true)),
        if (comesLater) t("orders.shipBy.overlap") else null,
        t(back),
    )
    Text(said.joinToString(" "), style = Shop.type.lead)
}
