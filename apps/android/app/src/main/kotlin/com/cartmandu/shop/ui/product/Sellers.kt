package com.cartmandu.shop.ui.product

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.data.DeliveryEstimate
import com.cartmandu.shop.data.Offer
import com.cartmandu.shop.data.ProductDetail
import com.cartmandu.shop.data.SellerRecord
import com.cartmandu.shop.rules.PickedOffers
import com.cartmandu.shop.rules.digits
import com.cartmandu.shop.rules.formatNpr
import com.cartmandu.shop.texts.Texts
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.parts.DistrictSheet
import com.cartmandu.shop.ui.parts.PromiseStrip
import com.cartmandu.shop.ui.parts.SectionTitle
import com.cartmandu.shop.ui.parts.Tile
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

/** Below this a buyer should look twice before choosing the lowest price. */
private const val WEAK_PERCENT = 80

/** Who sells it at this price, how that shop's orders went, and when it comes. */
@Composable
fun BestOffer(model: ProductModel, product: ProductDetail, picked: PickedOffers, go: Go) {
    val t = LocalTexts.current
    val offer = picked.best ?: return
    var choosing by rememberSaveable { mutableStateOf(false) }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        if (model.fromOffer && picked.requested == null) {
            Text(
                picked.linked?.let { t("options.sellerWithout", "seller" to it.sellerName) } ?: t("sale.noOffer"),
                style = Shop.type.lead,
                color = Colours.madder,
            )
        }
        Tile {
            Column(Modifier.padding(14.dp), Arrangement.spacedBy(4.dp)) {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                    Text(t(if (picked.requested == null) "catalog.bestOfferFrom" else "sale.selected"), style = Shop.type.lead)
                    Text(offer.sellerName, style = Shop.type.label)
                    if (offer.sellerVerified) Verified()
                }
                offer.sellerRecord?.let { Record(it) }
                SaleNote(offer, go)
            }
            HorizontalDivider(color = Colours.rule)
            DeliverTo(model.district, model.estimates[offer.id], offer) { choosing = true }
            if (offer.stock > 0) {
                HorizontalDivider(color = Colours.rule)
                HowMany(product, model, offer)
            }
        }
        PromiseStrip()
    }
    if (choosing) {
        DistrictSheet(
            chosen = model.district,
            onChoose = { _, district -> model.deliverTo(district); choosing = false },
            onClose = { choosing = false },
        )
    }
}

/** The whole row opens the list of districts. */
@Composable
private fun DeliverTo(district: String?, estimate: DeliveryEstimate?, offer: Offer, onChange: () -> Unit) {
    val t = LocalTexts.current
    Row(
        Modifier.fillMaxWidth().clickable(role = Role.Button, onClick = onChange).heightIn(min = 60.dp)
            .padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Icon(Icons.pin, contentDescription = null, tint = Colours.navyAction, modifier = Modifier.size(22.dp))
        Column(Modifier.weight(1f)) {
            Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                Text(t("delivery.deliverTo"), style = Shop.type.lead)
                Text(district ?: t("delivery.chooseDistrict"), style = Shop.type.label, color = Colours.navyAction)
            }
            Text(
                if (estimate == null) roughly(offer, t) else exactly(estimate, t),
                style = Shop.type.small,
                color = Colours.inkSoft,
            )
        }
        Icon(Icons.chevron, contentDescription = null, tint = Colours.inkFaint, modifier = Modifier.size(18.dp))
    }
}

/** Before a district is chosen: the seller's own days. */
private fun roughly(offer: Offer, t: Texts) =
    t("catalog.deliveryDays", "min" to offer.deliveryDaysMin, "max" to offer.deliveryDaysMax)

private fun exactly(estimate: DeliveryEstimate, t: Texts) = listOf(
    t("catalog.deliveryDays", "min" to estimate.daysMin, "max" to estimate.daysMax),
    fee(estimate.feePaisa, t),
    if (estimate.codAvailable) t("catalog.cod") else t("delivery.noCod"),
).joinToString(" · ")

private fun fee(paisa: Long, t: Texts) =
    if (paisa > 0) t("catalog.deliveryFee", "fee" to formatNpr(paisa, t.language)) else t("catalog.freeDelivery")

@Composable
private fun Verified() {
    Text("· " + LocalTexts.current("catalog.verifiedSeller"), style = Shop.type.lead, color = Colours.juniper)
}

/** "93% of 48 orders went well". Rounded down: 100% means every order (ADR 0043). */
@Composable
private fun Record(record: SellerRecord) {
    if (record.orders <= 0) return
    val t = LocalTexts.current
    val percent = record.good * 100 / record.orders
    val weak = percent < WEAK_PERCENT
    Text(
        t(
            if (weak) "shops.record.weak" else "shops.record.line",
            "share" to digits("$percent%", t.language),
            "count" to record.orders,
        ),
        style = if (weak) Shop.type.smallBold else Shop.type.small,
        color = if (weak) Colours.goldInk else Colours.inkSoft,
    )
}

/** A running festival sale, with a way to everything in it. */
@Composable
private fun SaleNote(offer: Offer, go: Go) {
    val sale = offer.sale ?: return
    val price = offer.salePricePaisa ?: return
    val t = LocalTexts.current
    Surface(
        onClick = { go(Route.Sale(sale.slug)) },
        shape = Corners.small,
        color = Colours.goldPale,
        contentColor = Colours.ink,
    ) {
        Column(Modifier.padding(horizontal = 10.dp, vertical = 8.dp)) {
            Text(t.productName(sale.nameEn, sale.nameNe), style = Shop.type.label, color = Colours.navyAction)
            Text(
                t(
                    "sale.offerNote",
                    "price" to formatNpr(price, t.language),
                    "usual" to formatNpr(offer.pricePaisa, t.language),
                    "count" to sale.unitsLeft,
                    "n" to sale.unitsLeft,
                ),
                style = Shop.type.small,
            )
        }
    }
}

/** Every seller of the product, the cheapest at the buyer's door first. A tap buys from another one. */
@Composable
fun Sellers(model: ProductModel, picked: PickedOffers) {
    val t = LocalTexts.current
    val anyRecord = picked.offers.any { it.sellerRecord != null }
    val several = picked.offers.size > 1
    SectionTitle(t("catalog.compareSellers", "count" to picked.offers.size))
    if (several) Text(t("app.tapSeller"), style = Shop.type.lead, color = Colours.inkSoft)
    Tile(if (several) Modifier.selectableGroup() else Modifier) {
        picked.offers.forEachIndexed { i, offer ->
            if (i > 0) HorizontalDivider(color = Colours.rule)
            Seller(
                offer,
                model,
                best = offer == picked.cheapest,
                on = if (several) offer == picked.best else null,
                comparesRecords = anyRecord,
            )
        }
    }
    if (picked.offers.any { it.sellerVerified }) {
        Text(t("catalog.verifiedNote"), style = Shop.type.small, color = Colours.inkSoft)
    }
}

/** [on]: whether the buttons buy from this one; null while there is only one. */
@Composable
private fun Seller(offer: Offer, model: ProductModel, best: Boolean, on: Boolean?, comparesRecords: Boolean) {
    val t = LocalTexts.current
    val estimate = model.estimates[offer.id]
    val has = offer.stock > 0
    val tap = if (on == null) {
        Modifier.semantics(mergeDescendants = true) {}
    } else {
        Modifier.selectable(on, enabled = has, role = Role.RadioButton) { model.buyFrom(offer) }
    }
    Row(
        tap.padding(14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        if (on != null) RadioButton(on, onClick = null, enabled = has)
        Column(Modifier.weight(1f), Arrangement.spacedBy(2.dp)) {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                Text(offer.sellerName, style = Shop.type.label)
                if (offer.sellerVerified) Verified()
            }
            if (offer.sellerRecord != null) {
                Record(offer.sellerRecord)
            } // Another seller here has a record, so a missing one needs a word.
            else if (comparesRecords) {
                Text(t("shops.record.tooFew"), style = Shop.type.small, color = Colours.inkSoft)
            }
            val stock = if (has) t("catalog.inStock", "count" to offer.stock) else t("catalog.outOfStock")
            val price = formatNpr(offer.salePricePaisa ?: offer.pricePaisa, t.language)
            Text(
                "$price + ${fee(estimate?.feePaisa ?: offer.deliveryFeePaisa, t)} · $stock",
                style = Shop.type.small,
                color = Colours.inkSoft,
            )
        }
        Column(horizontalAlignment = Alignment.End) {
            Text(formatNpr(model.price(offer), t.language), style = Shop.type.price)
            if (best) Text(t("catalog.bestPrice"), style = Shop.type.smallBold, color = Colours.juniper)
        }
    }
}
