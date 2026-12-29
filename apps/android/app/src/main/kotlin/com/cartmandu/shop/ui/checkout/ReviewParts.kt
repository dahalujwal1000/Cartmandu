package com.cartmandu.shop.ui.checkout

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.data.CouponResult
import com.cartmandu.shop.data.Load
import com.cartmandu.shop.data.Loader
import com.cartmandu.shop.data.PickupPoint
import com.cartmandu.shop.data.Quote
import com.cartmandu.shop.rules.formatNpr
import com.cartmandu.shop.texts.Texts
import com.cartmandu.shop.texts.cartProblem
import com.cartmandu.shop.ui.parts.ChoiceBox
import com.cartmandu.shop.ui.parts.FailedState
import com.cartmandu.shop.ui.parts.Field
import com.cartmandu.shop.ui.parts.QuietButton
import com.cartmandu.shop.ui.parts.TickRow
import com.cartmandu.shop.ui.parts.WaitingNote
import com.cartmandu.shop.ui.parts.WordButton
import com.cartmandu.shop.ui.parts.keys
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop
import java.io.IOException

private const val MESSAGE_MAX = 200
private const val CODE_MAX = 40

private val WHY_NO_CASH = mapOf(
    "cod_not_offered" to "checkout.payment.codNotOffered",
    "cod_not_in_area" to "checkout.payment.codNotInArea",
    "coming_soon" to "checkout.payment.comingSoon",
    "deposit_unavailable" to "checkout.payment.depositUnavailable",
)

/** To the door, or cheaper to a counter nearby. */
@Composable
fun DoorOrCounter(model: CheckoutModel, quote: Quote) {
    val t = LocalTexts.current
    val point = quote.address.pickupPoint
    val free = !model.pricing.running
    ChoiceBox(!model.collecting, model::toTheDoor, enabled = free) {
        Text(t("checkout.pickup.door"), style = Shop.type.label)
    }
    ChoiceBox(model.collecting, model::collect, enabled = free) {
        Text(t("checkout.pickup.collect"), style = Shop.type.label)
    }
    if (model.collecting) Counters(model, quote.address.district, point)
}

@Composable
private fun Counters(model: CheckoutModel, district: String, chosen: PickupPoint?) {
    val t = LocalTexts.current
    val shop = LocalShop.current
    val scope = rememberCoroutineScope()
    val points = remember(district) { Loader(scope, keptFirst = false) { shop.checkout.pickupPoints(district) }.load() }
    when (val state = points.state) {
        Load.Waiting -> WaitingNote()
        is Load.Failed -> FailedState(state.error, { points.load() })
        is Load.Ready -> {
            val list = state.value.items
            if (list.isEmpty()) {
                Text(t("checkout.pickup.none"), style = Shop.type.lead, color = Colours.inkSoft)
                return
            }
            val saving = formatNpr(state.value.discountPaisa, t.language)
            Text(t("checkout.pickup.saving", "amount" to saving), style = Shop.type.label, color = Colours.juniper)
            Text(t("checkout.pickup.choose"), style = Shop.type.lead)
            for (point in list) {
                ChoiceBox(point.id == chosen?.id, { model.collectAt(point.id) }, enabled = !model.pricing.running) {
                    Text(point.name, style = Shop.type.label)
                    Text("${point.address}, ${point.district}", style = Shop.type.small)
                    val hours = t("checkout.pickup.hours", "hours" to point.openingHours)
                    Text("$hours · ${point.phone}", style = Shop.type.small, color = Colours.inkSoft)
                }
            }
            Text(t("checkout.pickup.howItWorks"), style = Shop.type.small, color = Colours.inkSoft)
        }
    }
}

/** Cash on delivery, or why it is not possible for this order. */
@Composable
fun Payment(model: CheckoutModel) {
    val t = LocalTexts.current
    val cash = model.cash
    val possible = model.canPay
    ChoiceBox(possible, {}, enabled = possible) {
        Text(t("checkout.payment.cod"), style = Shop.type.label)
        if (possible) return@ChoiceBox
        val why = cash?.reason?.let { WHY_NO_CASH[it] } ?: "app.onlineOnly"
        Text(t(why), style = Shop.type.lead, color = Colours.goldInk)
    }
    if (cash == null || possible || cash.depositReasons.isEmpty()) return
    Text(t("checkout.depositWhy"), style = Shop.type.lead)
    for (reason in cash.depositReasons) Text("• " + t("risk.reasons.$reason"), style = Shop.type.lead)
}

/** The recipient's phone gets the delivery code, so the words say what to do with it. */
@Composable
fun Gift(on: Boolean, onChange: (Boolean) -> Unit, message: String, onMessage: (String) -> Unit, total: String) {
    val t = LocalTexts.current
    TickRow(t("checkout.gift.toggle"), on, onChange)
    if (!on) return
    Field(
        t("checkout.gift.message"),
        message,
        { onMessage(it.take(MESSAGE_MAX)) },
        hint = t("checkout.gift.count", "count" to message.length, "max" to MESSAGE_MAX),
        placeholder = t("checkout.gift.placeholder"),
        lines = 3,
    )
    Text(t("checkout.gift.code"), style = Shop.type.lead)
    Text(t("checkout.gift.slip"), style = Shop.type.lead)
    Text(t("checkout.gift.cod", "amount" to total), style = Shop.type.label, color = Colours.goldInk)
}

@Composable
fun Coupon(model: CheckoutModel) {
    val t = LocalTexts.current
    val answer = model.coupon
    val task = model.checkingCode
    if (answer?.applied == true) {
        val saved = formatNpr(answer.discountPaisa, t.language)
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                t("checkout.coupon.applied", "code" to answer.code, "amount" to saved),
                style = Shop.type.label,
                color = Colours.juniper,
                modifier = Modifier.weight(1f),
            )
            WordButton(t("checkout.coupon.remove"), model::removeCode, enabled = !task.running)
        }
        return
    }
    var code by rememberSaveable { mutableStateOf("") }
    fun check() {
        if (code.isNotBlank()) model.useCode(code.trim())
    }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Field(
            t("checkout.coupon.label"),
            code,
            { code = it.take(CODE_MAX) },
            error = if (task.error != null) t(couldNotCheck(task.error)) else answer?.let { refusal(it, t) },
            keyboard = keys(done = true).copy(capitalization = KeyboardCapitalization.Characters),
            onDone = ::check,
        )
        QuietButton(
            t(if (task.running) "checkout.coupon.checking" else "checkout.coupon.apply"),
            ::check,
            enabled = code.isNotBlank() && !task.running,
        )
    }
}

private fun couldNotCheck(error: IOException?): String {
    val words = error?.let(::cartProblem) ?: "cart.errors.generic"
    return if (words == "cart.errors.generic") "checkout.coupon.failed" else words
}

private fun refusal(answer: CouponResult, t: Texts): String {
    val least = formatNpr(answer.minOrderPaisa ?: 0, t.language)
    return t("checkout.coupon.reasons.${answer.reason}", "amount" to least)
}
