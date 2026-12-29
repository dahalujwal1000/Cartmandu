package com.cartmandu.shop.ui.cart

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Checkbox
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.key
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.data.CartGroup
import com.cartmandu.shop.data.CartItem
import com.cartmandu.shop.data.Glimpse
import com.cartmandu.shop.data.SavedItem
import com.cartmandu.shop.data.Task
import com.cartmandu.shop.rules.Parcel
import com.cartmandu.shop.rules.formatNpr
import com.cartmandu.shop.rules.ordered
import com.cartmandu.shop.texts.cartProblem
import com.cartmandu.shop.texts.cashWords
import com.cartmandu.shop.texts.daysWords
import com.cartmandu.shop.texts.feeWords
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.parts.InLine
import com.cartmandu.shop.ui.parts.ItemRow
import com.cartmandu.shop.ui.parts.OpenRow
import com.cartmandu.shop.ui.parts.OptionWords
import com.cartmandu.shop.ui.parts.Shown
import com.cartmandu.shop.ui.parts.Stepper
import com.cartmandu.shop.ui.parts.Tile
import com.cartmandu.shop.ui.parts.Verified
import com.cartmandu.shop.ui.parts.WordButton
import com.cartmandu.shop.ui.parts.rememberShown
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

private val ISSUES = mapOf(
    "unavailable" to "cart.issues.unavailable",
    "out_of_stock" to "cart.issues.outOfStock",
    "exceeds_stock" to "cart.issues.exceedsStock",
)

/** What comes from one shop, in one [parcel]; null while delivery to the chosen district isn't known. */
@Composable
fun SellerGroup(
    model: CartModel,
    group: CartGroup,
    parcel: Parcel?,
    go: Go,
    onRemoved: (CartItem) -> Unit,
    modifier: Modifier = Modifier,
) {
    val t = LocalTexts.current
    val lines = rememberShown(group.items) { it.id }
    Tile(modifier) {
        OpenRow({ go(Route.SellerOf(group.sellerId, group.items.map { it.productSlug })) }) {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                Text(group.sellerName, style = Shop.type.label)
                if (group.sellerVerified) Verified()
            }
            group.shipsFromDistrict?.let {
                Text(t("cart.shipsFrom", "district" to it), style = Shop.type.small, color = Colours.inkSoft)
            }
        }
        for (item in lines.all) {
            key(item.id) {
                lines.Line(item) {
                    Column {
                        HorizontalDivider(color = Colours.rule)
                        SwipeAway(model.line(item.id), { model.remove(item) { onRemoved(item) } }) {
                            CartLine(model, item, go, onRemoved)
                        }
                    }
                }
            }
        }
        HorizontalDivider(color = Colours.rule)
        Row(Modifier.padding(horizontal = 14.dp, vertical = 10.dp), Arrangement.spacedBy(12.dp)) {
            Text(
                when {
                    group.items.ordered.isEmpty() -> ""
                    model.delivery.district == null -> t("cart.feeNear", "delivery" to feeWords(group.deliveryFeePaisa, t))
                    parcel == null -> ""
                    else -> daysWords(parcel.daysMin, parcel.daysMax, t) + " · " + feeWords(parcel.feePaisa, t)
                },
                style = Shop.type.small,
                color = Colours.inkSoft,
                modifier = Modifier.weight(1f),
            )
            Text(
                "${t("cart.subtotal")} ${formatNpr(group.subtotalPaisa, t.language)}",
                style = Shop.type.smallBold,
            )
        }
    }
}

@Composable
private fun CartLine(model: CartModel, item: CartItem, go: Go, onRemoved: (CartItem) -> Unit) {
    val t = LocalTexts.current
    val task = model.line(item.id)
    val name = t.productName(item.nameEn, item.nameNe)
    val ticked = model.ticked(item)
    Column(Modifier.padding(start = 2.dp, end = 14.dp, top = 10.dp, bottom = 4.dp)) {
        ItemRow(Glimpse(item.productSlug, item.nameEn, item.nameNe, item.image), { go(Route.Product(item.productSlug)) }, before = {
            val spoken = t("cart.include", "name" to name)
            Checkbox(ticked, { model.tick(item, it) }, Modifier.semantics { contentDescription = spoken })
        }) {
            OptionWords(item.variantAttributes)
            // A seller who takes none takes none anywhere. That one takes it holds only where the shop has said so.
            val cash = model.delivery[item.offerId]?.codAvailable ?: false.takeIf { !item.codAvailable }
            val words = listOfNotNull(formatNpr(item.unitPricePaisa, t.language), cash?.let { cashWords(it, t) })
            Text(words.joinToString(" · "), style = Shop.type.small, color = Colours.inkSoft)
            item.issue?.let { issue ->
                ISSUES[issue]?.let { Text(t(it, "count" to item.maxQuantity), style = Shop.type.label, color = Colours.goldInk) }
            }
            Problem(task)
        }
        Row(
            Modifier.fillMaxWidth().padding(start = 12.dp, top = 6.dp),
            Arrangement.SpaceBetween,
            Alignment.CenterVertically,
        ) {
            if (item.issue == null || item.issue == "exceeds_stock") {
                val online = !LocalShop.current.net.offline
                Stepper(model.quantity(item), item.maxQuantity, { model.setQuantity(item, it) }, enabled = online)
            }
            Text(
                formatNpr(item.lineTotalPaisa, t.language),
                style = Shop.type.price,
                color = if (ticked) Colours.ink else Colours.inkSoft,
            )
        }
        FlowRow(Modifier.padding(start = 12.dp).then(InLine)) {
            WordButton(
                t("cart.remove"),
                { model.remove(item) { onRemoved(item) } },
                spoken = t("cart.removeItem", "name" to name),
                enabled = !task.running,
            )
            WordButton(
                t("cart.save"),
                { model.saveForLater(item) },
                spoken = t("cart.saveLabel", "name" to name),
                enabled = !task.running,
            )
        }
    }
}

/** Out of the cart, one tap from coming back. */
@Composable
fun SavedList(model: CartModel, saved: Shown<SavedItem>, go: Go, modifier: Modifier = Modifier) {
    val t = LocalTexts.current
    Tile(modifier) {
        Text(
            t("cart.saved", "n" to saved.size),
            style = Shop.type.bodyBold,
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
        )
        for (item in saved.all) {
            key(item.id) {
                saved.Line(item) {
                    Column {
                        HorizontalDivider(color = Colours.rule)
                        SavedLine(model, item, go)
                    }
                }
            }
        }
    }
}

@Composable
private fun SavedLine(model: CartModel, item: SavedItem, go: Go) {
    val t = LocalTexts.current
    val name = t.productName(item.nameEn, item.nameNe)
    val task = model.line(item.id)
    ItemRow(
        Glimpse(item.productSlug, item.nameEn, item.nameNe, item.image),
        { go(Route.Product(item.productSlug)) },
        Modifier.padding(start = 14.dp, end = 14.dp, top = 12.dp, bottom = 4.dp),
    ) {
        OptionWords(item.variantAttributes)
        Text(
            t("cart.savedLine", "price" to formatNpr(item.unitPricePaisa, t.language), "n" to item.quantity),
            style = Shop.type.small,
            color = Colours.inkSoft,
        )
        if (!item.available) Text(t("cart.savedUnavailable"), style = Shop.type.label, color = Colours.goldInk)
        Problem(task)
        Row(InLine) {
            WordButton(
                t("cart.move"),
                { model.moveToCart(item) },
                spoken = t("cart.moveLabel", "name" to name),
                enabled = item.available && !task.running,
            )
            WordButton(
                t("cart.remove"),
                { model.remove(item) },
                spoken = t("cart.removeSavedLabel", "name" to name),
                enabled = !task.running,
            )
        }
    }
}

@Composable
private fun Problem(task: Task) {
    task.error?.let { Text(LocalTexts.current(cartProblem(it)), style = Shop.type.lead, color = Colours.madder) }
}
