package com.cartmandu.shop.ui.home

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.grid.LazyGridScope
import androidx.compose.foundation.lazy.grid.LazyGridState
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.grid.itemsIndexed
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.State
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.data.Load
import com.cartmandu.shop.data.Recommendation
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.Screen
import com.cartmandu.shop.ui.opens
import com.cartmandu.shop.ui.parts.CardPage
import com.cartmandu.shop.ui.parts.FailedState
import com.cartmandu.shop.ui.parts.LanguageButton
import com.cartmandu.shop.ui.parts.LoadMore
import com.cartmandu.shop.ui.parts.ProductCard
import com.cartmandu.shop.ui.parts.PromiseStrip
import com.cartmandu.shop.ui.parts.SearchBar
import com.cartmandu.shop.ui.parts.SectionTitle
import com.cartmandu.shop.ui.parts.SwipeRow
import com.cartmandu.shop.ui.parts.Tile
import com.cartmandu.shop.ui.parts.arriving
import com.cartmandu.shop.ui.parts.cardWords
import com.cartmandu.shop.ui.parts.fitting
import com.cartmandu.shop.ui.parts.gives
import com.cartmandu.shop.ui.parts.listEnd
import com.cartmandu.shop.ui.parts.rememberArrival
import com.cartmandu.shop.ui.parts.rememberGridPlace
import com.cartmandu.shop.ui.parts.rememberTouch
import com.cartmandu.shop.ui.parts.waitingCards
import com.cartmandu.shop.ui.parts.wide
import com.cartmandu.shop.ui.rememberOpening
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

@Composable
fun HomeScreen(model: HomeModel, go: Go) {
    val state = rememberGridPlace(model.settled)
    Screen({ SearchBar(onSearch = { go(Route.Search()) }, end = { LanguageButton() }) }) {
        HomePage(model, state, go)
    }
    LoadMore(state, model.newest)
}

@Composable
private fun HomePage(model: HomeModel, state: LazyGridState, go: Go) {
    val t = LocalTexts.current
    val picked = model.picked.state
    val pickedNow = rememberArrival(picked is Load.Waiting)
    val dealsNow = rememberArrival(model.deals.isEmpty())
    val craftsNow = rememberArrival(model.crafts.isEmpty())
    val newNow = rememberArrival(model.arrivals.isEmpty())
    CardPage(model.refreshing, model::refresh, state = state, lookAgain = model::lookAgain, top = 12.dp) {
        wide("banners") { Banners(model, go) }
        wide("promise") { PromiseStrip() }
        wide("shortcuts") { Shortcuts(go) }
        wide("shop-for") { ShopForTiles(model.categories.state, go) }
        if (model.recent.isNotEmpty()) wide("recent") { RecentRow(model.recent) }
        when (picked) {
            Load.Waiting -> waitingCards()
            is Load.Ready -> picked(picked.value, go, pickedNow)
            // With other products the page goes on without these.
            is Load.Failed -> if (model.arrivals.isEmpty()) wide("failed") { FailedState(picked.error, model::retry) }
        }
        if (model.deals.isNotEmpty()) {
            wide("deals") {
                SwipeRow(
                    title = t("home.hero.deals.title"),
                    modifier = Modifier.arriving(dealsNow),
                    items = model.deals,
                    key = { it.offerId },
                    action = t("catalog.viewAll"),
                    onAction = { go(Route.Deals) },
                ) { deal, width ->
                    ProductCard(deal.product, width, Route.Product(deal.product.slug, deal.offerId), cardWords(deal, t))
                }
            }
        }
        if (model.crafts.isNotEmpty()) {
            wide("crafts") {
                SwipeRow(
                    title = t("home.crafts.title"),
                    modifier = Modifier.arriving(craftsNow),
                    items = model.crafts,
                    key = { it.id },
                    action = t("catalog.viewAll"),
                    onAction = { go(Route.Products(category = CRAFTS)) },
                ) { product, width -> ProductCard(product, width) }
            }
        }
        val arrivals = model.arrivals
        if (arrivals.isNotEmpty()) {
            wide("new") { SectionTitle(t("catalog.newArrivals"), Modifier.arriving(newNow)) }
            items(arrivals, key = { it.id }, contentType = { "card" }) { product ->
                ProductCard(product, Modifier.arriving(newNow))
            }
            listEnd(model.newest)
        }
    }
}

private fun LazyGridScope.picked(items: List<Recommendation>, go: Go, arrival: State<Float>) {
    if (items.isEmpty()) return
    val personal = isPersonal(items)
    wide("picked") {
        val t = LocalTexts.current
        SectionTitle(
            if (personal) t("home.picked") else t("home.popular"),
            Modifier.arriving(arrival),
            action = t("catalog.viewAll"),
            onAction = { go(Route.Products(sort = "rating")) },
        )
    }
    itemsIndexed(items, key = { _, it -> "picked-${it.product.id}" }, contentType = { _, _ -> "card" }) { i, item ->
        val t = LocalTexts.current
        val notes = remember(items, t) { onlyDifferent(items.map { reason(it, t) }) }
        ProductCard(item.product, Modifier.arriving(arrival), note = notes[i].takeIf { personal })
    }
}

private const val GROCERIES = "groceries-pets"

/** Five ways into the shop in one row. */
@Composable
private fun Shortcuts(go: Go) {
    val t = LocalTexts.current
    val groceries = LocalShop.current.categoryIcons.of(GROCERIES, GROCERIES)
    fun category(slug: String) = { go(Route.Products(category = slug)) }
    val words = listOf("nav.deals", "home.tech", "home.groceries", "home.living", "catalog.all").map { t(it) }
    Tile {
        BoxWithConstraints(Modifier.padding(4.dp)) {
            val style = Shop.type.smallBold.fitting(words, maxWidth / words.size - WORD_MARGIN)
            Row {
                val part = Modifier.weight(1f)
                Shortcut(Icons.tag, words[0], style, { go(Route.Deals) }, part, tint = Colours.goldStar)
                Shortcut(Icons.phone, words[1], style, category("electronic-devices"), part)
                Shortcut(groceries, words[2], style, category(GROCERIES), part)
                Shortcut(Icons.sofa, words[3], style, category("home-lifestyle"), part)
                Shortcut(Icons.layers, words[4], style, { go(Route.Products()) }, part, spoken = t("catalog.allProducts"))
            }
        }
    }
}

private val WORD_MARGIN = 8.dp

@Composable
private fun Shortcut(
    icon: ImageVector,
    text: String,
    style: TextStyle,
    onClick: () -> Unit,
    modifier: Modifier,
    tint: Color = Colours.navyDeep,
    spoken: String = text,
) {
    val touch = rememberTouch()
    val opening = rememberOpening()
    Surface(
        onClick = { opening(onClick) },
        modifier = modifier.opens(opening).gives(touch).semantics { contentDescription = spoken },
        color = Colours.white,
        interactionSource = touch,
    ) {
        Column(
            Modifier.heightIn(min = 60.dp).padding(vertical = 8.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterVertically),
        ) {
            Icon(icon, contentDescription = null, tint = tint, modifier = Modifier.size(22.dp))
            Text(text, style = style, color = Colours.navyDeep, textAlign = TextAlign.Center)
        }
    }
}
