package com.cartmandu.shop.ui.checkout

import android.util.Log
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.data.Load
import com.cartmandu.shop.data.Loader
import com.cartmandu.shop.data.PickupPoint
import com.cartmandu.shop.data.PickupPoints
import com.cartmandu.shop.data.Quote
import com.cartmandu.shop.data.value
import com.cartmandu.shop.rules.feeAtCounter
import com.cartmandu.shop.rules.feePaisa
import com.cartmandu.shop.rules.formatNpr
import com.cartmandu.shop.rules.isMeant
import com.cartmandu.shop.rules.ordered
import com.cartmandu.shop.rules.parcels
import com.cartmandu.shop.texts.Texts
import com.cartmandu.shop.ui.parts.ChoiceBox
import com.cartmandu.shop.ui.parts.FailedState
import com.cartmandu.shop.ui.parts.Field
import com.cartmandu.shop.ui.parts.InLine
import com.cartmandu.shop.ui.parts.WaitingNote
import com.cartmandu.shop.ui.parts.WordButton
import com.cartmandu.shop.ui.parts.keys
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop
import java.io.IOException
import kotlinx.coroutines.launch

/** So many counters are quicker to search than to read. */
private const val MANY = 6

/** Delivery to a counter: [route] is what the way to its district costs, [paisa] what is left to pay. */
private data class CounterFee(val route: Long, val paisa: Long)

/** To the door, or to a counter, which can cost less. */
@Composable
fun DoorOrCounter(model: CheckoutModel, quote: Quote) {
    val t = LocalTexts.current
    ChoiceBox(!model.collecting, model::toTheDoor, enabled = !model.busy) {
        Text(t("checkout.pickup.door"), style = Shop.type.label)
        Text(feeWords(model.feeToDoor, t), style = Shop.type.small, color = Colours.inkSoft)
    }
    ChoiceBox(model.collecting, model::collect, enabled = !model.busy) {
        Text(t("checkout.pickup.collect"), style = Shop.type.label)
    }
    if (model.collecting) Counters(model, model.near ?: quote.address.district)
}

@Composable
private fun Counters(model: CheckoutModel, district: String) {
    val t = LocalTexts.current
    val shop = LocalShop.current
    val scope = rememberCoroutineScope()
    val points = remember(district) { Loader(scope, keptFirst = false) { shop.checkout.pickupPoints(district) }.load() }
    when (val state = points.state) {
        Load.Waiting -> WaitingNote()
        is Load.Failed -> FailedState(state.error, { points.load() })
        is Load.Ready -> if (state.value.items.isEmpty()) {
            Text(t("checkout.pickup.none"), style = Shop.type.lead, color = Colours.inkSoft)
        } else {
            Text(t("checkout.pickup.choose"), style = Shop.type.lead)
            NearAndFar(model, state.value, district)
            Text(t("checkout.pickup.howItWorks"), style = Shop.type.small, color = Colours.inkSoft)
        }
    }
}

/** Those in other districts are there for who asks for them, or when there is none in the buyer's own. */
@Composable
private fun NearAndFar(model: CheckoutModel, points: PickupPoints, district: String) {
    val t = LocalTexts.current
    val (near, far) = points.items.partition { it.district.equals(district, ignoreCase = true) }
    var asked by rememberSaveable { mutableStateOf(false) }
    val open = asked || near.isEmpty() || far.any { it.id == model.counter }
    val shown = if (open) near + far else near
    val fees = counterFees(model, shown.map { it.district }.distinct(), points.discountPaisa)

    @Composable
    fun Boxes(some: List<PickupPoint>) = some.forEach { Counter(it, model, fees[it.district], points.discountPaisa) }

    if (near.isEmpty()) {
        Text(t("checkout.pickup.noneNearby", "district" to district), style = Shop.type.label, color = Colours.goldInk)
    } else {
        Heading(t("checkout.pickup.nearby", "district" to district))
        Boxes(near)
    }
    if (far.isEmpty()) return
    if (!open) {
        WordButton(t("checkout.pickup.showElsewhere", "n" to far.size), { asked = true }, InLine)
        return
    }
    Heading(t("checkout.pickup.elsewhere"))
    var part by rememberSaveable { mutableStateOf("") }
    if (far.size >= MANY) {
        Field(t("checkout.pickup.find"), part, { part = it }, keyboard = keys(done = true).copy(autoCorrectEnabled = false))
    }
    val found = far.filter { it.id == model.counter || isMeant(part, it, t) }
    if (found.isEmpty()) Text(t("checkout.pickup.notFound"), style = Shop.type.lead, color = Colours.inkSoft)
    Boxes(found)
}

private fun isMeant(part: String, point: PickupPoint, t: Texts) =
    isMeant(part, point.district, t.nepaliDistrict(point.district)) ||
        "${point.name} ${point.address}".contains(part.trim(), ignoreCase = true)

@Composable
private fun Heading(words: String) = Text(words, Modifier.semantics { heading() }, style = Shop.type.label)

/** What delivery to these districts costs, each asked for once. Where no answer comes nothing exact is said. */
@Composable
private fun counterFees(model: CheckoutModel, districts: List<String>, off: Long): Map<String, CounterFee> {
    val shop = LocalShop.current
    val cart = model.cart.state.value
    val offers = cart?.items?.ordered.orEmpty().map { it.offerId }
    val fees = remember(offers) { mutableStateMapOf<String, CounterFee>() }
    LaunchedEffect(offers, districts) {
        if (cart == null || offers.isEmpty()) return@LaunchedEffect
        for (district in districts - fees.keys) {
            launch {
                try {
                    val terms = shop.catalogue.estimates(district, offers)
                    val sent = parcels(cart, terms::get) ?: return@launch
                    fees[district] = CounterFee(sent.feePaisa, sent.feeAtCounter(off))
                } catch (e: IOException) {
                    Log.i("Counters", "The fee is said once the counter is chosen: ${e.message}")
                }
            }
        }
    }
    return fees
}

@Composable
private fun Counter(point: PickupPoint, model: CheckoutModel, asked: CounterFee?, off: Long) {
    val t = LocalTexts.current
    val fee = model.feeAt(point)?.let { CounterFee(asked?.route ?: it, it) } ?: asked
    ChoiceBox(point.id == model.counter, { model.collectAt(point.id) }, enabled = !model.busy) {
        Text(point.name, style = Shop.type.label)
        Text("${point.address}, ${t.district(point.district)}", style = Shop.type.small)
        FeeLines(fee, point.district, model.feeToDoor, off)
        val hours = t("checkout.pickup.hours", "hours" to point.openingHours)
        Text("$hours · ${point.phone}", style = Shop.type.small, color = Colours.inkSoft)
    }
}

/** The fee, what it is beside the one to the [door], and where the way to the counter costs more, why it is
 *  not simply [off] less. */
@Composable
private fun FeeLines(fee: CounterFee?, district: String, door: Long, off: Long) {
    val t = LocalTexts.current
    if (fee == null) {
        if (door > 0) Text(t("checkout.pickup.saving", "amount" to formatNpr(off, t.language)), style = Shop.type.small)
        return
    }
    val cheaper = fee.paisa < door
    val words = "${feeWords(fee.paisa, t)}, ${besideTheDoor(fee.paisa - door, t)}"
    Text(words, style = Shop.type.small, color = if (cheaper) Colours.juniper else Colours.ink)
    if (fee.route == door || fee.route == fee.paisa) return
    val way = t(
        "checkout.pickup.split",
        "route" to formatNpr(fee.route, t.language),
        "district" to district,
        "off" to formatNpr(fee.route - fee.paisa, t.language),
    )
    Text(way, style = Shop.type.small, color = Colours.inkSoft)
}

private fun feeWords(paisa: Long, t: Texts) =
    if (paisa == 0L) t("cart.freeDelivery") else t("checkout.pickup.fee", "fee" to formatNpr(paisa, t.language))

private fun besideTheDoor(more: Long, t: Texts) = when {
    more == 0L -> t("checkout.pickup.same")
    more < 0 -> t("checkout.pickup.less", "amount" to formatNpr(-more, t.language))
    else -> t("checkout.pickup.more", "amount" to formatNpr(more, t.language))
}
