package com.cartmandu.shop.ui.orders

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.keepScreenOn
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.cartmandu.shop.data.OrderDetail
import com.cartmandu.shop.rules.CASH_ON_DELIVERY
import com.cartmandu.shop.rules.formatNpr
import com.cartmandu.shop.rules.formatNumber
import com.cartmandu.shop.rules.formatTime
import com.cartmandu.shop.texts.cartProblem
import com.cartmandu.shop.ui.checkout.CounterWords
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop
import java.time.OffsetDateTime
import kotlinx.coroutines.delay

/** The clock of a phone that slept goes on, but a waiting app does not: look at it often. */
private const val CLOCK_MS = 20_000L

/** What the buyer can find in the parcel (ADR 0044). */
private val FOUND = listOf("wrong_item", "damaged", "missing_items", "not_as_described")
private const val MOST_LETTERS = 300

/** The rider, or the counter, has the parcel for the buyer. They open it there, and only then does the
 *  code release the money. */
@Composable
fun DoorPanel(model: OrderModel, order: OrderDetail) {
    val t = LocalTexts.current
    var wrong by remember { mutableStateOf(false) }
    val found = order.doorProblem
    Surface(Modifier.fillMaxWidth(), Corners.card, Colours.navyShell, Colours.white) {
        Column(Modifier.padding(18.dp), Arrangement.spacedBy(14.dp)) {
            Text(
                t.handover(order.collected, if (found == null) "orders.atDoorTitle" else "orders.door.giveBackTitle"),
                style = Shop.type.title,
                modifier = Modifier.semantics {
                    heading()
                    liveRegion = LiveRegionMode.Polite
                },
            )
            order.address.pickupPoint?.let { CounterWords(it) }
            if (found == null) CheckFirst(order) else GiveBack(order, found.problem)
            if (found == null) {
                Code(model, order)
                DarkButton(t("orders.door.wrong"), { wrong = true }, enabled = !model.door.running)
            } else {
                DarkButton(t("orders.door.fine"), model::fineAfterAll, enabled = !model.door.running)
            }
            if (!wrong) model.door.error?.let { Problem(t(cartProblem(it))) }
        }
    }
    if (wrong) {
        ProblemSheet(
            title = t("orders.door.wrong"),
            reasons = FOUND,
            note = NoteField(t("orders.door.note"), MOST_LETTERS),
            hint = t.handover(order.collected, "orders.door.whatHappens"),
            send = t("orders.door.giveBack"),
            task = model.door,
            problem = ::cartProblem,
            onSend = { problem, note -> model.somethingIsWrong(problem, note) { wrong = false } },
            onClose = { wrong = false },
        )
    }
}

@Composable
private fun CheckFirst(order: OrderDetail) {
    val t = LocalTexts.current
    val name = order.address.recipientName
    val check = if (order.isGift) "orders.door.checkGift" else "orders.door.check"
    Text(t.handover(order.collected, check, "name" to name), style = Shop.type.body)
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        for (item in order.items) {
            val count = formatNumber(item.quantity.toLong(), t.language)
            Text("$count × ${t.productName(item.nameEn, item.nameNe)}", style = Shop.type.bodyBold)
        }
    }
    if (order.paymentMethod == CASH_ON_DELIVERY) {
        val cash = formatNpr(order.totalPaisa - order.depositPaisa, t.language)
        Text(t("orders.atDoorCash", "amount" to cash), style = Shop.type.section, color = Colours.gold)
    }
}

@Composable
private fun GiveBack(order: OrderDetail, problem: String) {
    val t = LocalTexts.current
    val money = if (order.paymentMethod == CASH_ON_DELIVERY) "orders.door.payNothing" else "orders.door.stillHeld"
    Text(t("orders.door.said", "problem" to t("orders.after.reason.$problem")), style = Shop.type.body)
    Text(t.handover(order.collected, money), style = Shop.type.section, color = Colours.gold)
    Text(t.handover(order.collected, "orders.door.next"), style = Shop.type.lead, color = Colours.goldWash)
}

/** Where no message is sent (ADR 0039) the code is on this page, and only when it is asked for. */
@Composable
private fun Code(model: OrderModel, order: OrderDetail) {
    val t = LocalTexts.current
    val expires = order.deliveryCodeExpiresAt
    val code = model.code
    if (isOver(expires)) {
        Text(t.handover(order.collected, "shopUI.buyerExpired"), style = Shop.type.body, color = Colours.goldWash)
        return
    }
    if (!order.deliveryCodeOnPage) {
        Text(t.handover(order.collected, "orders.atDoorNote"), style = Shop.type.body, color = Colours.goldWash)
        return
    }
    if (order.isGift) {
        val pass = t.handover(order.collected, "orders.code.gift", "name" to order.address.recipientName)
        Text(pass, style = Shop.type.lead, color = Colours.goldWash)
    }
    if (code != null && expires != null) {
        Digits(code, expires)
    } else {
        Button(
            model::openCode,
            Modifier.fillMaxWidth().heightIn(min = 52.dp),
            enabled = !model.opening.running,
            shape = Corners.small,
            colors = ButtonDefaults.buttonColors(
                containerColor = Colours.gold,
                contentColor = Colours.navyShell,
                disabledContainerColor = Colours.goldWash,
                disabledContentColor = Colours.navyShell,
            ),
        ) { Text(t("orders.code.show"), style = Shop.type.bodyBold) }
    }
    if (model.opening.error != null) Problem(t("orders.code.failed"))
}

/** Large enough to be read from the buyer's phone, which stays on meanwhile. */
@Composable
private fun Digits(code: String, expires: String) {
    val t = LocalTexts.current
    val spoken = code.toList().joinToString(" ")
    Column(Modifier.keepScreenOn().semantics { liveRegion = LiveRegionMode.Polite }) {
        Text(t("orders.code.label"), style = Shop.type.label, color = Colours.goldWash)
        Text(
            code,
            style = Shop.type.hero.copy(fontSize = 44.sp, lineHeight = 54.sp, letterSpacing = 6.sp, fontWeight = FontWeight.Bold),
            modifier = Modifier.semantics { contentDescription = spoken },
        )
        Text(t("orders.code.until", "time" to formatTime(expires, t.language)), style = Shop.type.lead, color = Colours.goldWash)
    }
}

/** Whether the time of the code is up, also when that happens while the page is open. */
@Composable
private fun isOver(expires: String?): Boolean {
    val end = remember(expires) { expires?.let { OffsetDateTime.parse(it).toInstant().toEpochMilli() } } ?: return false
    var over by remember(end) { mutableStateOf(end <= System.currentTimeMillis()) }
    LaunchedEffect(end) {
        while (!over) {
            delay((end - System.currentTimeMillis()).coerceIn(1, CLOCK_MS))
            over = end <= System.currentTimeMillis()
        }
    }
    return over
}

@Composable
private fun Problem(words: String) {
    Text(
        words,
        style = Shop.type.label,
        color = Colours.goldWash,
        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
    )
}

/** What else can be done here, on the navy ground. */
@Composable
private fun DarkButton(text: String, onClick: () -> Unit, enabled: Boolean) {
    Button(
        onClick,
        Modifier.fillMaxWidth().heightIn(min = 48.dp),
        enabled = enabled,
        shape = Corners.small,
        border = BorderStroke(1.dp, Colours.navyWashLine),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 10.dp),
        colors = ButtonDefaults.buttonColors(
            containerColor = Colours.navyShell,
            contentColor = Colours.white,
            disabledContainerColor = Colours.navyShell,
            disabledContentColor = Colours.navyWashLine,
        ),
    ) { Text(text, style = Shop.type.label) }
}
