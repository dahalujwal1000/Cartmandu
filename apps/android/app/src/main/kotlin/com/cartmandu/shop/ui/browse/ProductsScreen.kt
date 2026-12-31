package com.cartmandu.shop.ui.browse

import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.data.Load
import com.cartmandu.shop.rules.formatNumber
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.Screen
import com.cartmandu.shop.ui.parts.CardPage
import com.cartmandu.shop.ui.parts.Chip
import com.cartmandu.shop.ui.parts.ChoiceSheet
import com.cartmandu.shop.ui.parts.EmptyState
import com.cartmandu.shop.ui.parts.FailedState
import com.cartmandu.shop.ui.parts.FromTheTop
import com.cartmandu.shop.ui.parts.InLine
import com.cartmandu.shop.ui.parts.LoadMore
import com.cartmandu.shop.ui.parts.MainButton
import com.cartmandu.shop.ui.parts.MoreAside
import com.cartmandu.shop.ui.parts.ProductCard
import com.cartmandu.shop.ui.parts.SIDE
import com.cartmandu.shop.ui.parts.SearchBar
import com.cartmandu.shop.ui.parts.WordButton
import com.cartmandu.shop.ui.parts.arriving
import com.cartmandu.shop.ui.parts.listEnd
import com.cartmandu.shop.ui.parts.outOfMargin
import com.cartmandu.shop.ui.parts.rememberArrival
import com.cartmandu.shop.ui.parts.rememberGridPlace
import com.cartmandu.shop.ui.parts.waitingCards
import com.cartmandu.shop.ui.parts.wide
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

private enum class Open { FILTERS, SORT }

/** [head] stands above the list instead of its title, and [onRefresh] loads that again. */
@Composable
fun ProductsScreen(
    model: ProductsModel,
    go: Go,
    onBack: () -> Unit,
    onRefresh: () -> Unit = {},
    head: @Composable () -> Unit = { Title(model, go) },
) {
    val t = LocalTexts.current
    val state = rememberGridPlace(model.products.whole)
    var open by rememberSaveable { mutableStateOf<Open?>(null) }
    val query = model.query
    val old = model.products.outdated
    val arrival = rememberArrival(model.products.state is Load.Waiting || old)
    Screen({ SearchBar(onSearch = { go(Route.Search(query.q)) }, onBack = onBack, query = query.q) }) {
        val refresh = { model.products.load(keep = true); onRefresh() }
        val lookAgain = { model.products.lookAgain(); onRefresh() }
        CardPage(model.products.refreshing, refresh, state = state, lookAgain = lookAgain) {
            wide("title", head)
            stickyHeader("choices") { Choices(model, stuck = { state.firstVisibleItemIndex > 0 }, onOpen = { open = it }) }
            when (val products = model.products.state) {
                Load.Waiting -> waitingCards()
                is Load.Failed -> wide("failed") { FailedState(products.error, model::retry) }
                is Load.Ready -> {
                    if (products.value.isEmpty()) wide("empty") { Nothing(model, go) }
                    items(products.value, key = { it.id }, contentType = { "card" }) { product ->
                        // One size was asked for: the page of the product has it chosen.
                        val size = query.sizes.singleOrNull()
                        ProductCard(
                            product,
                            Modifier.arriving(arrival),
                            Route.Product(product.slug, size = size),
                            faded = old,
                        )
                    }
                    listEnd(model.products)
                }
            }
        }
    }
    LoadMore(state, model.products)
    FromTheTop(state, model.products)
    when (open) {
        Open.SORT -> ChoiceSheet(
            title = t("catalog.sortBy"),
            options = model.sorts.map { it to t("catalog.sort.$it") },
            chosen = query.sort,
            onChoose = { model.change(query.copy(sort = it)); open = null },
            onClose = { open = null },
        )
        Open.FILTERS -> FilterSheet(query, model.first, { model.change(it); open = null }, { open = null })
        null -> Unit
    }
}

/** What the list is of. When a word of the search is misspelled, it says what was read instead. */
@Composable
private fun Title(model: ProductsModel, go: Go) {
    val t = LocalTexts.current
    val query = model.query
    val q = query.q
    val corrected = model.first?.corrected
    val category = model.place?.first
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(
            when {
                corrected != null -> t("search.corrected", "q" to corrected)
                q != null -> t("search.resultsFor", "q" to q)
                category != null -> t.categoryName(category.nameEn, category.nameNe)
                query.category != null -> "" // its name is on the way
                else -> t("catalog.allProducts")
            },
            style = Shop.type.title,
            modifier = Modifier.semantics {
                heading()
                if (corrected != null) liveRegion = LiveRegionMode.Polite
            },
        )
        if (q == null) return@Column
        if (corrected != null) {
            val asTyped = Route.Products(q, query.category, query.sort, asTyped = true)
            WordButton(t("search.asTyped", "q" to q), { go(asTyped) }, InLine)
        }
        when (model.first?.match) {
            "any" -> HowWell(t("search.partialMatch"))
            "similar" -> HowWell(t("search.similar", "q" to (corrected ?: q)))
        }
    }
}

/** How well a search was met; also read out when it comes. */
@Composable
private fun HowWell(words: String) = Text(
    words,
    style = Shop.type.lead,
    color = Colours.inkSoft,
    modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
)

/** One row from edge to edge: filters, order, and the parts of the category. It stays at the top while
 *  the products go away under it. */
@Composable
private fun Choices(model: ProductsModel, stuck: () -> Boolean, onOpen: (Open) -> Unit) {
    val row = rememberScrollState()
    Box(
        Modifier.outOfMargin(SIDE).background(Colours.cream).height(IntrinsicSize.Min)
            .drawWithContent {
                drawContent()
                if (stuck()) drawRect(Colours.rule, Offset(0f, size.height - 1.dp.toPx()), Size(size.width, 1.dp.toPx()))
            },
    ) {
        Chips(model, row, onOpen)
        MoreAside(row)
    }
}

@Composable
private fun Chips(model: ProductsModel, row: ScrollState, onOpen: (Open) -> Unit) {
    val t = LocalTexts.current
    val query = model.query
    val on = query.filtersOn()
    val (category, main) = model.place ?: (null to null)
    Row(
        Modifier.fillMaxWidth().horizontalScroll(row).padding(horizontal = SIDE, vertical = 6.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        val number = if (on > 0) " (${formatNumber(on.toLong(), t.language)})" else ""
        Chip(t("catalog.filters") + number, { onOpen(Open.FILTERS) }, selected = on > 0, icon = Icons.filter)
        Chip(t("catalog.sort.${query.sort}"), { onOpen(Open.SORT) }, icon = Icons.arrowDown)
        if (main != null) {
            Chip(
                t("categoryPage.everythingShort"),
                { model.change(query.copy(category = main.slug)) },
                selected = category == main,
            )
            for (part in main.children) {
                Chip(
                    t.categoryName(part.nameEn, part.nameNe),
                    { model.change(query.copy(category = part.slug)) },
                    selected = part == category,
                )
            }
        }
    }
}

@Composable
private fun Nothing(model: ProductsModel, go: Go) {
    val t = LocalTexts.current
    val query = model.query
    val q = query.q
    when {
        query.filtersOn() > 0 -> EmptyState(Icons.filter, t("catalog.empty")) {
            MainButton(t("catalog.clearAll"), { model.change(query.withoutFilters()) })
        }
        q != null -> EmptyState(Icons.search, t("search.noResults", "q" to q), hint = t("search.noResultsHint")) {
            MainButton(t("catalog.seeAll"), { go(Route.Products()) })
        }
        query.seller != null -> EmptyState(Icons.box, t("shops.nothing"))
        else -> EmptyState(Icons.layers, t("categoryPage.empty")) {
            MainButton(t("catalog.seeAll"), { go(Route.Products()) })
        }
    }
}
