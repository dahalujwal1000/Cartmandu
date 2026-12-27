package com.cartmandu.shop.ui.orders

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.data.OrderDetail
import com.cartmandu.shop.rules.CASH_ON_DELIVERY
import com.cartmandu.shop.rules.OrderStatus
import com.cartmandu.shop.rules.formatDateTime
import com.cartmandu.shop.rules.formatNpr
import com.cartmandu.shop.rules.formatNumber
import com.cartmandu.shop.texts.issueProblem
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.checkout.AddressWords
import com.cartmandu.shop.ui.openWebsite
import com.cartmandu.shop.ui.parts.AmountRow
import com.cartmandu.shop.ui.parts.ItemRow
import com.cartmandu.shop.ui.parts.OptionWords
import com.cartmandu.shop.ui.parts.Part
import com.cartmandu.shop.ui.parts.QuietButton
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

private const val MOST_LETTERS = 1000
private val WHAT_HAPPENED = listOf("damaged", "wrong_item", "not_as_described", "missing_items", "other")

/** Nothing was paid for these, so there is nothing to give a receipt for. */
private val NO_RECEIPT = setOf(OrderStatus.TO_PAY, OrderStatus.CANCELLED)

@Composable
fun Items(order: OrderDetail, go: Go) {
    val t = LocalTexts.current
    Part(t("orders.items")) {
        order.items.forEachIndexed { i, item ->
            if (i > 0) HorizontalDivider(color = Colours.rule)
            ItemRow(t.productName(item.nameEn, item.nameNe), item.image, { go(Route.Product(item.productSlug)) }) {
                OptionWords(item.variantAttributes)
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    val each = formatNpr(item.unitPricePaisa, t.language)
                    val count = formatNumber(item.quantity.toLong(), t.language)
                    Text("$each × $count", style = Shop.type.lead, color = Colours.inkSoft, modifier = Modifier.weight(1f))
                    Text(formatNpr(item.lineTotalPaisa, t.language), style = Shop.type.label)
                }
            }
        }
    }
}

@Composable
fun Sums(order: OrderDetail) {
    val t = LocalTexts.current
    Part(title = null) {
        AmountRow(t("cart.subtotal"), order.subtotalPaisa)
        AmountRow(t("cart.delivery"), order.deliveryFeePaisa)
        if (order.discountPaisa > 0) {
            AmountRow(t("orders.couponDiscount"), order.discountPaisa, colour = Colours.juniper, off = true)
        }
        HorizontalDivider(color = Colours.rule)
        AmountRow(t("cart.total"), order.totalPaisa, strong = true)
        val paid = "${t("orders.paymentMethod")}: ${paidWith(order.paymentMethod, t)}"
        Text(paid, style = Shop.type.lead, color = Colours.inkSoft)
        if (order.paymentMethod == CASH_ON_DELIVERY && order.depositPaisa > 0) {
            AmountRow(t("orders.deposit"), order.depositPaisa)
            AmountRow(t("orders.cashDue"), order.totalPaisa - order.depositPaisa)
        }
    }
}

@Composable
fun Destination(order: OrderDetail) {
    val t = LocalTexts.current
    Part(t("orders.deliverTo")) {
        AddressWords(order.address, t)
        val point = order.address.pickupPoint ?: return@Part
        HorizontalDivider(color = Colours.rule)
        Column {
            Text(t("checkout.pickup.at"), style = Shop.type.lead, color = Colours.inkSoft)
            Text(point.name, style = Shop.type.label)
            Text("${point.address}, ${point.district}", style = Shop.type.lead)
            Text(t("checkout.pickup.hours", "hours" to point.openingHours), style = Shop.type.lead)
            Text(point.phone, style = Shop.type.lead)
        }
    }
}

/** Return it, or report a problem, while there is time (ADR 0022); and what came of it. */
@Composable
fun AfterDelivery(model: OrderModel, order: OrderDetail) {
    val t = LocalTexts.current
    val can = order.canReturn || order.canReport
    if (!can && order.issues.isEmpty()) return
    var kind by remember { mutableStateOf<String?>(null) }
    Part(t("orders.after.title")) {
        for (issue in order.issues) Text(whereItStands(issue, order.events, t), style = Shop.type.body)
        if (can && order.returnUntil != null) {
            val until = formatDateTime(order.returnUntil, t.language, bs = true)
            Text(t("orders.after.until", "date" to until), style = Shop.type.lead, color = Colours.inkSoft)
        }
        if (order.canReturn) QuietButton(t("orders.after.returnButton"), { kind = "return" }, Modifier.fillMaxWidth())
        if (order.canReport) QuietButton(t("orders.after.reportButton"), { kind = "problem" }, Modifier.fillMaxWidth())
    }
    val open = kind ?: return
    val isReturn = open == "return"
    ProblemSheet(
        title = t(if (isReturn) "orders.after.returnButton" else "orders.after.reportButton"),
        reasons = WHAT_HAPPENED,
        note = NoteField(t("orders.after.detailsLabel"), MOST_LETTERS),
        // A guest's order is only on this phone, so for them there is no other place.
        hint = if (LocalShop.current.session.user == null) null else t("app.photosOnWebsite"),
        send = t(if (isReturn) "orders.after.sendReturn" else "orders.after.sendReport"),
        task = model.reporting,
        problem = ::issueProblem,
        onSend = { reason, details -> model.report(open, reason, details) { kind = null } },
        onClose = { kind = null },
    )
}

@Composable
fun CashBack(paisa: Long) {
    val t = LocalTexts.current
    Text(t("orders.after.cashBack", "amount" to formatNpr(paisa, t.language)), style = Shop.type.body)
}

/** One line of the history. An order that was found by its number doesn't say who, or why. */
data class Happened(val status: String, val at: String, val by: String? = null, val reason: String? = null)

/** The newest first. */
@Composable
fun History(events: List<Happened>) {
    val t = LocalTexts.current
    Part(t("orders.history")) {
        for (event in events.asReversed()) {
            Column(Modifier.semantics(mergeDescendants = true) {}) {
                Text(t("orders.status.${event.status}"), style = Shop.type.label)
                val more = listOfNotNull(
                    formatDateTime(event.at, t.language),
                    event.by?.let { t("orders.by.$it") },
                    event.reason?.let { reasonText(it, event.by.orEmpty(), t) },
                )
                Text(more.joinToString(" · "), style = Shop.type.small, color = Colours.inkSoft)
            }
        }
    }
}

/** What only the website can do with an order. */
@Composable
fun OnTheWebsite(order: OrderDetail) {
    val t = LocalTexts.current
    val context = LocalContext.current
    val shop = LocalShop.current
    val pages = buildList {
        add(t("chat.message", "seller" to order.sellerName) to "/orders/${order.id}")
        if (order.status == OrderStatus.DELIVERED) {
            for (item in order.items) {
                val name = t.productName(item.nameEn, item.nameNe)
                add(t("orders.rateItem", "name" to name) to "/products/${item.productSlug}#reviews")
            }
        }
        if (order.status !in NO_RECEIPT) add(t("docs.receiptLink") to "/orders/${order.id}/receipt")
        if (order.isGift) add(t("orders.gift.slipLink") to "/orders/${order.id}/gift-slip")
    }
    Part(t("app.onWebsite")) {
        Text(t("app.onWebsiteHint"), style = Shop.type.small, color = Colours.inkSoft)
        Column {
            for ((words, page) in pages) {
                Row(
                    Modifier.fillMaxWidth().clickable(role = Role.Button) { openWebsite(context, shop.api.address(page)) }
                        .heightIn(min = 48.dp),
                    Arrangement.spacedBy(12.dp),
                    Alignment.CenterVertically,
                ) {
                    Text(words, style = Shop.type.label, color = Colours.navyAction, modifier = Modifier.weight(1f))
                    Icon(Icons.chevron, contentDescription = null, tint = Colours.inkSoft, modifier = Modifier.size(20.dp))
                }
            }
        }
    }
}
