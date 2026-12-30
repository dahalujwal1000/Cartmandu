package com.cartmandu.shop.ui.checkout

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.layout.positionInParent
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.data.Cart
import com.cartmandu.shop.data.Quote
import com.cartmandu.shop.data.Refused
import com.cartmandu.shop.data.Shipment
import com.cartmandu.shop.rules.formatDay
import com.cartmandu.shop.rules.formatNpr
import com.cartmandu.shop.rules.formatNumber
import com.cartmandu.shop.rules.optionText
import com.cartmandu.shop.texts.Texts
import com.cartmandu.shop.texts.cartProblem
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.parts.ActionBar
import com.cartmandu.shop.ui.parts.AmountRow
import com.cartmandu.shop.ui.parts.GAP
import com.cartmandu.shop.ui.parts.Note
import com.cartmandu.shop.ui.parts.NumberedSteps
import com.cartmandu.shop.ui.parts.SIDE
import com.cartmandu.shop.ui.parts.Tile
import com.cartmandu.shop.ui.parts.Tone
import com.cartmandu.shop.ui.parts.WhenBackOnline
import com.cartmandu.shop.ui.parts.WordButton
import com.cartmandu.shop.ui.parts.outOfDate
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop
import kotlin.math.roundToInt
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

/** What the buyer can only put right in the cart. */
private val FIX_IN_CART = setOf("insufficient_stock", "offer_unavailable", "cart_not_ready")

/** A last look at everything, and the button that orders. */
@Composable
fun ReviewStep(model: CheckoutModel, quote: Quote, go: Go) {
    val t = LocalTexts.current
    // What the cart said first. Once the order is placed it is empty.
    val feeBefore by produceState(model.feeInCart) {
        if (value == null) value = snapshotFlow { model.feeInCart }.filterNotNull().first()
    }
    var gift by rememberSaveable { mutableStateOf(false) }
    var message by rememberSaveable { mutableStateOf("") }
    val total = formatNpr(quote.totalPaisa, t.language)
    // For the place before the last change: no longer true, and the buyer must not act on it.
    val changing = model.unpriced || model.counterMissing
    val old = Modifier.outOfDate(changing)
    val page = rememberScrollState()
    val scope = rememberCoroutineScope()
    var counters by remember { mutableIntStateOf(0) }
    LaunchedEffect(Unit) {
        if (model.counterMissing) page.animateScrollTo(snapshotFlow { counters }.first { it > 0 })
    }
    Column(Modifier.fillMaxWidth()) {
        Column(
            Modifier.weight(1f).verticalScroll(page).padding(SIDE),
            Arrangement.spacedBy(GAP),
        ) {
            WhereTo(model, quote, changing)
            val changed = notAsSaid(quote, model.shopsDistrict, feeBefore, t)
            if (changed != null && !changing) Note(changed, Tone.LOOK)
            val place = Modifier.onPlaced { counters = it.positionInParent().y.roundToInt() }
            Block(t("checkout.pickup.legend"), place) { DoorOrCounter(model, quote) }
            quote.shipments.forEachIndexed { i, shipment -> Parcel(i + 1, shipment, t, old) }
            Block(t("checkout.paymentStep"), old) { Payment(model) }
            Block(null) {
                Gift(gift, { gift = it }, message, { message = it }) {
                    GiftWords(total.takeIf { model.canPay }, model.collecting, changing)
                }
            }
            Block(null) { Coupon(model) }
            Block(t("cart.summary"), old) { Sum(quote, t) }
            if (model.canPay) Block(t("checkout.next.title"), old) { WhatNext(total, model.collecting, gift, t) }
        }
        InTheWay(model, quote, go) {
            model.collect()
            scope.launch { page.animateScrollTo(counters) }
        }
        ActionBar(
            t("cart.total"),
            quote.totalPaisa,
            t(if (model.placing.running) "checkout.placing" else "checkout.placeOrder"),
            { model.order(gift, message) },
            enabled = model.canOrder && !LocalShop.current.net.offline,
            amount = old,
        ) { if (model.canPay && !model.counterMissing) GoesTo(quote, old) }
    }
}

/** Another place or another fee than in the cart. */
private fun notAsSaid(quote: Quote, chosen: String?, feeBefore: Long?, t: Texts): String? {
    val place = quote.address.pickupPoint?.district ?: quote.address.district
    val fees = arrayOf(
        "before" to formatNpr(feeBefore ?: 0, t.language),
        "after" to formatNpr(quote.deliveryFeePaisa, t.language),
    )
    val sameFee = feeBefore == null || feeBefore == quote.deliveryFeePaisa
    if (chosen == null || chosen == place) {
        val changed = if (quote.address.pickupPoint == null) "checkout.changedFee" else "checkout.pickup.changedFee"
        return if (sameFee) null else t(changed, *fees)
    }
    val goesTo = t("checkout.otherPlace", "district" to place, "chosen" to t.district(chosen))
    return when {
        feeBefore == null -> goesTo
        sameFee -> "$goesTo ${t("checkout.sameFee")}"
        else -> "$goesTo ${t("checkout.otherFee", *fees)}"
    }
}

/** Right above the button, wherever the page is scrolled to. */
@Composable
private fun InTheWay(model: CheckoutModel, quote: Quote, go: Go, onCollect: () -> Unit) {
    val t = LocalTexts.current
    WhenBackOnline(model::backOnline)
    val error = model.placing.error ?: model.pricing.error
    if (error == null && !model.counterMissing && model.canPay) return
    Column(Modifier.padding(horizontal = SIDE, vertical = 8.dp)) {
        if (error == null) {
            if (model.counterMissing) Note(t("checkout.pickup.choose"), Tone.LOOK) else NoPayment(model, quote, go, onCollect)
            return@Column
        }
        Note(t(cartProblem(error)), Tone.BAD)
        when {
            (error as? Refused)?.code in FIX_IN_CART -> WordButton(t("checkout.backToCart"), { go(Route.Cart) })
            model.unpriced -> WordButton(t("catalog.retry"), model::tryAgain, enabled = !model.busy)
        }
    }
}

@Composable
fun Block(title: String?, modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    Tile(modifier) {
        Column(Modifier.padding(14.dp), Arrangement.spacedBy(8.dp)) {
            if (title != null) Text(title, style = Shop.type.bodyBold, modifier = Modifier.semantics { heading() })
            content()
        }
    }
}

/** What one seller sends, and when it is there. */
@Composable
private fun Parcel(number: Int, shipment: Shipment, t: Texts, modifier: Modifier) {
    Block(t("checkout.shipment", "n" to number, "seller" to shipment.sellerName), modifier) {
        Text(arrival(shipment, t), style = Shop.type.label, color = Colours.juniper)
        for (item in shipment.items) {
            val name = t.productName(item.nameEn, item.nameNe)
            Column {
                AmountRow("$name × ${formatNumber(item.quantity.toLong(), t.language)}", item.lineTotalPaisa)
                val options = optionText(item.variantAttributes, t)
                if (options.isNotEmpty()) Text(options, style = Shop.type.small, color = Colours.inkSoft)
            }
        }
        HorizontalDivider(color = Colours.rule)
        AmountRow(
            t("checkout.deliveryFrom", "district" to shipment.shipsFromDistrict),
            shipment.deliveryFeePaisa,
            colour = Colours.inkSoft,
        )
    }
}

private fun arrival(shipment: Shipment, t: Texts): String {
    val from = formatDay(shipment.earliestDate, t.language, bs = true)
    val to = formatDay(shipment.latestDate, t.language, bs = true)
    return if (from == to) t("checkout.arrivesOn", "date" to from) else t("checkout.arrivesBetween", "from" to from, "to" to to)
}

@Composable
private fun Sum(quote: Quote, t: Texts) {
    AmountRow(t("cart.subtotal"), quote.subtotalPaisa)
    AmountRow(t("cart.delivery"), quote.deliveryFeePaisa)
    val coupon = quote.coupon
    if (coupon != null && coupon.applied && quote.discountPaisa > 0) {
        AmountRow(t("checkout.coupon.row", "code" to coupon.code), quote.discountPaisa, colour = Colours.juniper, off = true)
    }
    HorizontalDivider(color = Colours.rule)
    AmountRow(t("cart.total"), quote.totalPaisa, strong = true)
}

/** Before the buyer orders: when the money changes hands, where, and who has it ready. */
@Composable
private fun WhatNext(total: String, atCounter: Boolean, gift: Boolean, t: Texts) {
    val arrives = if (atCounter) "checkout.next.counter" else "checkout.next.door"
    val then = when {
        gift -> if (atCounter) "checkout.next.giftCounter" else "checkout.next.giftDoor"
        else -> "${arrives}Detail"
    }
    val gives = if (gift) "checkout.next.giftCode" else "checkout.next.code"
    val pays = if (gift) "checkout.next.giftCodCode" else "checkout.next.codCode"
    NumberedSteps(
        listOf(
            t("checkout.next.place") to t("checkout.next.codPlace"),
            t(arrives) to t(then),
            t(gives) to t(pays, "amount" to total),
        ),
    )
}
