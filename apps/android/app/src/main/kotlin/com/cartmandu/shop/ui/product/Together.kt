package com.cartmandu.shop.ui.product

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Checkbox
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.data.Glimpse
import com.cartmandu.shop.data.Offer
import com.cartmandu.shop.data.ProductDetail
import com.cartmandu.shop.rules.feeTogether
import com.cartmandu.shop.rules.formatNpr
import com.cartmandu.shop.texts.cartProblem
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.parts.ItemRow
import com.cartmandu.shop.ui.parts.LocalNotices
import com.cartmandu.shop.ui.parts.Note
import com.cartmandu.shop.ui.parts.QuietButton
import com.cartmandu.shop.ui.parts.SectionTitle
import com.cartmandu.shop.ui.parts.Tile
import com.cartmandu.shop.ui.parts.Tone
import com.cartmandu.shop.ui.parts.outOfDateSoon
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

/** The product and what goes well with it: what they cost together, and one button for all. */
@Composable
fun Together(model: ProductModel, product: ProductDetail, offer: Offer, go: Go, onChoiceMissing: () -> Unit) {
    val t = LocalTexts.current
    val goesWell = model.goesWell
    val main = Thing(product, offer, model.delivery[offer.id])
    val others = goesWell.others
    val chosen = listOf(main) + others.filter(goesWell::ticked)
    SectionTitle(t(if (goesWell.bought) "together.bought" else "together.goesWith"))
    Tile {
        Row(main, ticked = true, onTick = null, onOpen = null)
        for (thing in others) {
            HorizontalDivider(color = Colours.rule)
            Row(thing, goesWell.ticked(thing), { goesWell.tick(thing, it) }) { go(Route.Product(thing.slug)) }
        }
        HorizontalDivider(color = Colours.rule)
        Column(Modifier.padding(14.dp), Arrangement.spacedBy(4.dp)) {
            val items = chosen.sumOf(Thing::price)
            val fee = feeTogether(chosen.map { it.sellerId to it.fee })
            val known = model.delivery.known(offer.id) && others.all { goesWell.delivery.known(it.offerId) }
            Column(Modifier.outOfDateSoon(!known), Arrangement.spacedBy(4.dp)) {
                Text(formatNpr(items + fee, t.language), style = Shop.type.title)
                Text(
                    t("together.breakdown", "items" to formatNpr(items, t.language), "fee" to formatNpr(fee, t.language)),
                    style = Shop.type.lead,
                    color = Colours.inkSoft,
                )
            }
            if (chosen.size > 1 && chosen.all { it.sellerId == main.sellerId }) {
                Text(
                    t("together.oneParcel${chosen.size}", "seller" to offer.sellerName),
                    style = Shop.type.lead,
                    color = Colours.inkSoft,
                )
            }
            AddAll(model, product, chosen, go, onChoiceMissing)
        }
    }
}

@Composable
private fun AddAll(model: ProductModel, product: ProductDetail, chosen: List<Thing>, go: Go, onChoiceMissing: () -> Unit) {
    val t = LocalTexts.current
    val touch = LocalHapticFeedback.current
    val notices = LocalNotices.current
    val goesWell = model.goesWell
    val adding = goesWell.adding
    val add = {
        if (model.needsChoice(product)) {
            touch.performHapticFeedback(HapticFeedbackType.Reject)
            model.askForChoice()
            onChoiceMissing()
        } else {
            goesWell.add(chosen) {
                touch.performHapticFeedback(HapticFeedbackType.Confirm)
                notices.say(t("cart.added"), t("cart.view")) { go(Route.CartNow) }
            }
        }
    }
    QuietButton(
        t(if (adding.running) "cart.adding" else "together.add${chosen.size}"),
        add,
        Modifier.fillMaxWidth().padding(top = 8.dp),
        enabled = !adding.running && !LocalShop.current.net.offline,
    )
    val refused = goesWell.refused
    val problem = adding.error
    if (refused != null && problem != null) {
        val name = t.productName(refused.nameEn, refused.nameNe)
        Note("${t("together.notAdded", "name" to name)} ${t(cartProblem(problem))}", Tone.BAD)
    }
}

/** Without [onTick] it is the product of the page, which is always in. */
@Composable
private fun Row(thing: Thing, ticked: Boolean, onTick: ((Boolean) -> Unit)?, onOpen: (() -> Unit)?) {
    val t = LocalTexts.current
    val name = t.productName(thing.nameEn, thing.nameNe)
    ItemRow(
        Glimpse(thing.slug, thing.nameEn, thing.nameNe, thing.image),
        onOpen,
        Modifier.padding(start = 2.dp, end = 14.dp, top = 10.dp, bottom = 10.dp),
        name = if (onTick == null) "${t("together.this")} $name" else name,
        before = {
            val spoken = t("together.include", "name" to name)
            Box(Modifier.size(48.dp), Alignment.Center) {
                if (onTick == null) {
                    Icon(Icons.check, contentDescription = null, tint = Colours.inkSoft, modifier = Modifier.size(20.dp))
                } else {
                    Checkbox(ticked, onTick, Modifier.semantics { contentDescription = spoken })
                }
            }
        },
    ) {
        Text(
            formatNpr(thing.price, t.language),
            style = Shop.type.price,
            color = if (ticked) Colours.ink else Colours.inkSoft,
            textDecoration = if (ticked) null else TextDecoration.LineThrough,
        )
    }
}
