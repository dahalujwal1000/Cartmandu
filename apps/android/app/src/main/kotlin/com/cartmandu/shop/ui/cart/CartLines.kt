package com.cartmandu.shop.ui.cart

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Checkbox
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.data.CartGroup
import com.cartmandu.shop.data.CartItem
import com.cartmandu.shop.data.ProductImage
import com.cartmandu.shop.data.SavedItem
import com.cartmandu.shop.data.Task
import com.cartmandu.shop.rules.formatNpr
import com.cartmandu.shop.rules.optionText
import com.cartmandu.shop.texts.cartProblem
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.parts.InLine
import com.cartmandu.shop.ui.parts.Photo
import com.cartmandu.shop.ui.parts.Stepper
import com.cartmandu.shop.ui.parts.Tile
import com.cartmandu.shop.ui.parts.WordButton
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

private val ISSUES = mapOf(
    "unavailable" to "cart.issues.unavailable",
    "out_of_stock" to "cart.issues.outOfStock",
    "exceeds_stock" to "cart.issues.exceedsStock",
)

/** What comes from one shop, in one parcel. */
@Composable
fun SellerGroup(model: CartModel, group: CartGroup, go: Go, onRemoved: (CartItem) -> Unit) {
    val t = LocalTexts.current
    Tile {
        Column(Modifier.padding(horizontal = 14.dp, vertical = 10.dp)) {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                Text(group.sellerName, style = Shop.type.label)
                if (group.sellerVerified) {
                    Text("· " + t("catalog.verifiedSeller"), style = Shop.type.lead, color = Colours.juniper)
                }
            }
            group.shipsFromDistrict?.let {
                Text(t("cart.shipsFrom", "district" to it), style = Shop.type.small, color = Colours.inkSoft)
            }
        }
        for (item in group.items) {
            HorizontalDivider(color = Colours.rule)
            CartLine(model, item, go, onRemoved)
        }
        HorizontalDivider(color = Colours.rule)
        Row(Modifier.padding(horizontal = 14.dp, vertical = 10.dp), Arrangement.spacedBy(12.dp)) {
            val fee = group.deliveryFeePaisa
            Text(
                if (fee > 0) t("catalog.deliveryFee", "fee" to formatNpr(fee, t.language)) else t("cart.freeDelivery"),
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
        ItemRow(name, item.image, { go(Route.Product(item.productSlug)) }, before = {
            val spoken = t("cart.include", "name" to name)
            Checkbox(ticked, { model.tick(item, it) }, Modifier.semantics { contentDescription = spoken })
        }) {
            Options(optionText(item.variantAttributes, t))
            val cash = if (item.codAvailable) " · " + t("catalog.cod") else ""
            Text(formatNpr(item.unitPricePaisa, t.language) + cash, style = Shop.type.small, color = Colours.inkSoft)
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
                Stepper(model.quantity(item), item.maxQuantity, { model.setQuantity(item, it) })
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
fun SavedList(model: CartModel, saved: List<SavedItem>, go: Go) {
    val t = LocalTexts.current
    Tile {
        Text(
            t("cart.saved", "n" to saved.size),
            style = Shop.type.bodyBold,
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
        )
        for (item in saved) {
            HorizontalDivider(color = Colours.rule)
            val name = t.productName(item.nameEn, item.nameNe)
            val task = model.line(item.id)
            ItemRow(
                name,
                item.image,
                { go(Route.Product(item.productSlug)) },
                Modifier.padding(start = 14.dp, end = 14.dp, top = 12.dp, bottom = 4.dp),
            ) {
                Options(optionText(item.variantAttributes, t))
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
    }
}

/** A small photo, the name, and what there is to say about it. Photo and name open the product. */
@Composable
private fun ItemRow(
    name: String,
    image: ProductImage?,
    onOpen: () -> Unit,
    modifier: Modifier = Modifier,
    before: @Composable RowScope.() -> Unit = {},
    about: @Composable ColumnScope.() -> Unit,
) {
    Row(modifier, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        before()
        // The name beside it opens the same page: a screen reader needs only one of them.
        Photo(image, Modifier.size(72.dp).clip(Corners.small).clearAndSetSemantics {}.clickable(onClick = onOpen))
        Column(Modifier.weight(1f), Arrangement.spacedBy(2.dp)) {
            Text(
                name,
                style = Shop.type.bodyBold,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.clickable(onClick = onOpen),
            )
            about()
        }
    }
}

@Composable
private fun Options(words: String) {
    if (words.isNotEmpty()) Text(words, style = Shop.type.label)
}

@Composable
private fun Problem(task: Task) {
    task.error?.let { Text(LocalTexts.current(cartProblem(it)), style = Shop.type.lead, color = Colours.madder) }
}
