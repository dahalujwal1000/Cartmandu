package com.cartmandu.shop.ui.product

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.data.DeliveryTerms
import com.cartmandu.shop.data.Offer
import com.cartmandu.shop.data.ProductDetail
import com.cartmandu.shop.data.Terms
import com.cartmandu.shop.rules.PickedOffers
import com.cartmandu.shop.rules.formatNpr
import com.cartmandu.shop.texts.Texts
import com.cartmandu.shop.texts.cashWords
import com.cartmandu.shop.texts.daysWords
import com.cartmandu.shop.texts.feeWords
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.chat.MessageRow
import com.cartmandu.shop.ui.opens
import com.cartmandu.shop.ui.parts.DeliverTo
import com.cartmandu.shop.ui.parts.OpenRow
import com.cartmandu.shop.ui.parts.PromiseStrip
import com.cartmandu.shop.ui.parts.RecordLine
import com.cartmandu.shop.ui.parts.SectionTitle
import com.cartmandu.shop.ui.parts.Tile
import com.cartmandu.shop.ui.parts.Verified
import com.cartmandu.shop.ui.parts.leastWidth
import com.cartmandu.shop.ui.parts.outOfDateSoon
import com.cartmandu.shop.ui.rememberOpening
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

/** Who sells it at this price, how that shop's orders went, and when it comes. */
@Composable
fun BestOffer(model: ProductModel, product: ProductDetail, picked: PickedOffers, go: Go) {
    val t = LocalTexts.current
    val offer = picked.best ?: return
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        if (model.fromOffer && picked.requested == null) {
            Text(
                picked.linked?.let { t("options.sellerWithout", "seller" to it.sellerName) } ?: t("sale.noOffer"),
                style = Shop.type.lead,
                color = Colours.madder,
            )
        }
        Tile {
            OpenRow({ go(Route.Seller(offer.sellerSlug)) }) {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                    Text(t(if (picked.requested == null) "catalog.bestOfferFrom" else "sale.selected"), style = Shop.type.lead)
                    Text(offer.sellerName, style = Shop.type.label)
                    if (offer.sellerVerified) Verified()
                }
                offer.sellerRecord?.let { RecordLine(it.good, it.orders) }
            }
            HorizontalDivider(color = Colours.rule)
            val about = Route.NewTalk(offer.sellerName, seller = offer.sellerId, product = product.slug)
            MessageRow(about, go, Modifier.padding(horizontal = 14.dp))
            SaleNote(offer, go)
            HorizontalDivider(color = Colours.rule)
            DeliverTo(whatItIsLike(model.delivery, offer, t))
            if (offer.stock > 0) {
                HorizontalDivider(color = Colours.rule)
                HowMany(product, model, offer)
            }
        }
        PromiseStrip()
    }
}

/** Never the seller's own days under the name of another district. */
private fun whatItIsLike(delivery: DeliveryTerms, offer: Offer, t: Texts): String {
    delivery[offer.id]?.let {
        return listOf(daysWords(it.daysMin, it.daysMax, t), feeWords(it.feePaisa, t), cashWords(it.codAvailable, t)).joinToString(" · ")
    }
    if (delivery.district != null) return notYet(delivery, offer, t)
    return t("app.nearSeller", "min" to offer.deliveryDaysMin, "max" to offer.deliveryDaysMax)
}

private fun notYet(delivery: DeliveryTerms, offer: Offer, t: Texts): String =
    t(if (delivery.about(offer.id) == Terms.MISSING) "delivery.termsMissing" else "delivery.checkingTerms")

/** For a list of sellers: who is quicker, and who takes cash. The fee stands beside the price. */
private fun daysAndCash(delivery: DeliveryTerms, offer: Offer, t: Texts): String {
    val known = delivery[offer.id]
    if (known == null && delivery.district != null) return notYet(delivery, offer, t)
    val days = known?.let { daysWords(it.daysMin, it.daysMax, t) }
        ?: t("delivery.daysNear", "min" to offer.deliveryDaysMin, "max" to offer.deliveryDaysMax)
    return "$days · ${cashWords(known?.codAvailable ?: offer.codAvailable, t)}"
}

/** A running festival sale, with a way to everything in it. */
@Composable
private fun SaleNote(offer: Offer, go: Go) {
    val sale = offer.sale ?: return
    val price = offer.salePricePaisa ?: return
    val t = LocalTexts.current
    val opening = rememberOpening()
    Surface(
        onClick = { opening { go(Route.Sale(sale.slug)) } },
        modifier = Modifier.padding(start = 14.dp, end = 14.dp, bottom = 12.dp).opens(opening),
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
    val known = model.delivery.known(offer.id)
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
        FlowRow(Modifier.weight(1f), Arrangement.spacedBy(12.dp), Arrangement.spacedBy(4.dp), Alignment.CenterVertically) {
            Column(Modifier.weight(1f).widthIn(min = leastWidth), Arrangement.spacedBy(2.dp)) {
                About(offer, model.delivery, comparesRecords)
            }
            Column(Modifier.outOfDateSoon(!known), horizontalAlignment = Alignment.End) {
                Text(formatNpr(model.price(offer), t.language), style = Shop.type.price)
                if (best) Text(t("catalog.bestPrice"), style = Shop.type.smallBold, color = Colours.juniper)
            }
        }
    }
}

/** Who sells it, how their orders went, and what the price is made of. */
@Composable
private fun About(offer: Offer, delivery: DeliveryTerms, comparesRecords: Boolean) {
    val t = LocalTexts.current
    FlowRow(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
        Text(offer.sellerName, style = Shop.type.label)
        if (offer.sellerVerified) Verified()
    }
    if (offer.sellerRecord != null) {
        RecordLine(offer.sellerRecord.good, offer.sellerRecord.orders)
    } // Another seller here has a record, so a missing one needs a word.
    else if (comparesRecords) {
        Text(t("shops.record.tooFew"), style = Shop.type.small, color = Colours.inkSoft)
    }
    val stock = if (offer.stock > 0) t("catalog.inStock", "count" to offer.stock) else t("catalog.outOfStock")
    val price = formatNpr(offer.salePricePaisa ?: offer.pricePaisa, t.language)
    val fee = if (delivery.known(offer.id)) " + " + feeWords(delivery[offer.id]?.feePaisa ?: offer.deliveryFeePaisa, t) else ""
    Text("$price$fee · $stock", style = Shop.type.small, color = Colours.inkSoft)
    if (offer.stock > 0) Text(daysAndCash(delivery, offer, t), style = Shop.type.small, color = Colours.inkSoft)
}
