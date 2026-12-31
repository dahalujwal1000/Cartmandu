package com.cartmandu.shop.ui.browse

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyGridScope
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.data.Category
import com.cartmandu.shop.data.Load
import com.cartmandu.shop.data.Loader
import com.cartmandu.shop.rules.formatNpr
import com.cartmandu.shop.texts.Texts
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.parts.FailedState
import com.cartmandu.shop.ui.parts.LocalBottomSpace
import com.cartmandu.shop.ui.parts.Photo
import com.cartmandu.shop.ui.parts.Saving
import com.cartmandu.shop.ui.parts.WaitingBox
import com.cartmandu.shop.ui.parts.WhenBackOnline
import com.cartmandu.shop.ui.parts.WholeWords
import com.cartmandu.shop.ui.parts.arriving
import com.cartmandu.shop.ui.parts.cardWords
import com.cartmandu.shop.ui.parts.leastWidth
import com.cartmandu.shop.ui.parts.opensPage
import com.cartmandu.shop.ui.parts.opensProduct
import com.cartmandu.shop.ui.parts.rememberArrival
import com.cartmandu.shop.ui.parts.rememberGridPlace
import com.cartmandu.shop.ui.parts.wide
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

val AISLE_SIDE = 12.dp
val TILE_GAP = 10.dp

/** Two tiles in a row on a phone. With large text they go one below the other, on a tablet there are more. */
private val TILE_LEAST = 100.dp
private val ICON_BOX = 72.dp
private const val WAITING_TILES = 2

/** What is in the chosen entry of the rail: its parts, products, and a category that goes with it ([also]). */
@Composable
fun AisleView(aisle: Aisle, shelf: Loader<List<OnShelf>>, also: Category?, go: Go, modifier: Modifier) {
    val t = LocalTexts.current
    val arrival = rememberArrival(shelf.state is Load.Waiting)
    val main = (aisle as? Aisle.Main)?.category
    // Under the parts of a category nobody misses the products that did not load.
    if (main != null && shelf.state is Load.Failed) WhenBackOnline { shelf.load() }
    LazyVerticalGrid(
        columns = GridCells.Adaptive(leastTile),
        state = rememberGridPlace(shelf.state !is Load.Waiting),
        modifier = modifier.fillMaxHeight().background(Colours.white),
        contentPadding = PaddingValues(AISLE_SIDE, 4.dp, AISLE_SIDE, AISLE_SIDE + LocalBottomSpace.current),
        horizontalArrangement = Arrangement.spacedBy(TILE_GAP),
        verticalArrangement = Arrangement.spacedBy(TILE_GAP),
    ) {
        wide("title") { Title(aisle.title(t), aisle.seeAll(t)) { go(aisle.page) } }
        if (main != null) {
            items(main.fullestFirst, key = { it.slug }, contentType = { "part" }) { PartTile(it, main, go) }
        }
        if (also != null) wide("also") { SeeAlso(also) { go(Route.Products(category = also.slug)) } }
        when (val state = shelf.state) {
            Load.Waiting -> {
                if (main != null) wide("new") { NewIn(aisle.title(t), line = main.children.isNotEmpty()) }
                items(WAITING_TILES, contentType = { "waiting" }) { WaitingBox(Modifier.fillMaxWidth().aspectRatio(1f), Corners.card) }
            }
            is Load.Failed -> if (main == null) wide("failed") { FailedState(state.error, { shelf.load() }) }
            is Load.Ready -> {
                val products = state.value
                if (products.isNotEmpty() && main != null) {
                    wide("new") { NewIn(aisle.title(t), line = main.children.isNotEmpty()) }
                }
                if (products.isEmpty() && main == null) wide("none") { Text(aisle.nothing(t), style = Shop.type.lead) }
                products(products, Modifier.arriving(arrival))
            }
        }
    }
}

private val leastTile: Dp
    @Composable get() = maxOf(TILE_LEAST, with(LocalDensity.current) { Shop.type.small.fontSize.toDp() } * 6)

private fun Aisle.title(t: Texts): String = when (this) {
    Aisle.Deals -> t("nav.deals")
    is Aisle.Main -> t.categoryName(category.nameEn, category.nameNe)
    Aisle.Everything -> t("catalog.allProducts")
}

private fun Aisle.seeAll(t: Texts): String {
    val count = (this as? Aisle.Main)?.category?.productCount ?: return t("categoryPage.seeAll")
    return t("categoryPage.seeAllCount", "count" to count)
}

private val Aisle.page: Route
    get() = when (this) {
        Aisle.Deals -> Route.Deals
        is Aisle.Main -> Route.Products(category = category.slug)
        Aisle.Everything -> Route.Products()
    }

private fun Aisle.nothing(t: Texts): String = t(if (this == Aisle.Deals) "deals.empty" else "categoryPage.empty")

/** The name, and the way to everything in it: beside the name, or under it when there is no room. */
@Composable
private fun Title(name: String, seeAll: String, onSeeAll: () -> Unit) {
    FlowRow(Modifier.fillMaxWidth(), Arrangement.spacedBy(8.dp), itemVerticalAlignment = Alignment.CenterVertically) {
        Text(
            name,
            Modifier.weight(1f).widthIn(min = leastWidth).padding(vertical = 8.dp).semantics { heading() },
            style = Shop.type.section,
            autoSize = WholeWords(Shop.type.section.fontSize),
        )
        // The button cuts what stands out of it, and the last letter in Nepali does.
        TextButton(onSeeAll, contentPadding = PaddingValues(end = 4.dp)) {
            Text(seeAll, style = Shop.type.label, color = Colours.navyAction)
        }
    }
}

/** From children's clothes to toys and baby care, and back: parents look in both. */
@Composable
private fun SeeAlso(other: Category, onOpen: () -> Unit) {
    val t = LocalTexts.current
    TextButton(onOpen, contentPadding = PaddingValues(horizontal = 2.dp)) {
        val name = t.categoryName(other.nameEn, other.nameNe)
        Text(t("categoryPage.seeAlso", "name" to name), Modifier.weight(1f), style = Shop.type.label, color = Colours.navyAction)
    }
}

@Composable
private fun NewIn(name: String, line: Boolean) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        if (line) HorizontalDivider(Modifier.padding(top = 4.dp), color = Colours.rule)
        Text(
            LocalTexts.current("categoryPage.newIn", "name" to name),
            Modifier.semantics { heading() },
            style = Shop.type.bodyBold,
            autoSize = WholeWords(Shop.type.bodyBold.fontSize),
        )
    }
}

/** One part of a category: its icon, its name and how much is in it. */
@Composable
private fun PartTile(part: Category, main: Category, go: Go) {
    val t = LocalTexts.current
    val icon = LocalShop.current.categoryIcons.of(part.slug, main.slug)
    Column(Modifier.opensPage { go(Route.Products(category = part.slug)) }.padding(bottom = 6.dp)) {
        Box(Modifier.fillMaxWidth().height(ICON_BOX).background(Colours.creamShade, Corners.card), Alignment.Center) {
            Icon(icon, contentDescription = null, tint = Colours.goldInk, modifier = Modifier.size(28.dp))
        }
        Text(
            t.categoryName(part.nameEn, part.nameNe),
            Modifier.padding(start = 2.dp, end = 2.dp, top = 6.dp),
            style = Shop.type.label,
            autoSize = WholeWords(Shop.type.label.fontSize),
        )
        part.productCount?.let {
            Text(t("orders.items", "count" to it), Modifier.padding(horizontal = 2.dp), style = Shop.type.small, color = Colours.inkSoft)
        }
    }
}

private fun LazyGridScope.products(products: List<OnShelf>, modifier: Modifier) =
    items(products, key = { it.deal?.offerId ?: it.product.id }, contentType = { "product" }) { SmallCard(it, modifier) }

/** A card for a narrow place: photo, name and price. */
@Composable
private fun SmallCard(item: OnShelf, modifier: Modifier) {
    val t = LocalTexts.current
    val product = item.product
    val words = item.deal?.let { cardWords(it, t) } ?: cardWords(product, t)
    val to = Route.Product(product.slug, offer = item.deal?.offerId)
    Column(modifier.opensProduct(product, to, words.pricePaisa).padding(bottom = 6.dp)) {
        Photo(product.image, Modifier.fillMaxWidth().aspectRatio(1f).clip(Corners.card).border(1.dp, Colours.rule, Corners.card))
        Column(Modifier.padding(horizontal = 2.dp)) {
            Text(
                t.productName(product.nameEn, product.nameNe),
                Modifier.padding(top = 6.dp),
                style = Shop.type.label,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            if (words.pricePaisa == null) {
                Text(t("catalog.unavailable"), style = Shop.type.small, color = Colours.inkSoft)
            } else {
                Text(formatNpr(words.pricePaisa, t.language), style = Shop.type.bodyBold)
                Text(t("catalog.withLocalDelivery"), style = Shop.type.small, color = Colours.inkSoft)
            }
            if (item.deal != null) words.before?.let { Saving(it.percent, it.saving) }
        }
    }
}
