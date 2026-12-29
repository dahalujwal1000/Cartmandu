package com.cartmandu.shop.ui.browse

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.grid.LazyGridScope
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.State
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.cartmandu.shop.ShopContainer
import com.cartmandu.shop.data.DealItem
import com.cartmandu.shop.data.Load
import com.cartmandu.shop.data.Loader
import com.cartmandu.shop.data.Page
import com.cartmandu.shop.data.Pager
import com.cartmandu.shop.data.SaleEvent
import com.cartmandu.shop.data.value
import com.cartmandu.shop.rules.formatDateTime
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.Screen
import com.cartmandu.shop.ui.parts.CardPage
import com.cartmandu.shop.ui.parts.Clock
import com.cartmandu.shop.ui.parts.EmptyState
import com.cartmandu.shop.ui.parts.FailedState
import com.cartmandu.shop.ui.parts.LoadMore
import com.cartmandu.shop.ui.parts.MainButton
import com.cartmandu.shop.ui.parts.ProductCard
import com.cartmandu.shop.ui.parts.SearchBar
import com.cartmandu.shop.ui.parts.SectionTitle
import com.cartmandu.shop.ui.parts.Tile
import com.cartmandu.shop.ui.parts.arriving
import com.cartmandu.shop.ui.parts.cardWords
import com.cartmandu.shop.ui.parts.listEnd
import com.cartmandu.shop.ui.parts.rememberArrival
import com.cartmandu.shop.ui.parts.rememberGridPlace
import com.cartmandu.shop.ui.parts.waitingCards
import com.cartmandu.shop.ui.parts.wide
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

class DealsModel(shop: ShopContainer, private val kept: SavedStateHandle) : ViewModel() {
    val deals = pager(shop, small = false)

    /** Too small to be called a deal. */
    val smaller = pager(shop, small = true)

    /** When a price has just changed, its offer can be in both lists for a moment. */
    val drops: List<DealItem>
        get() {
            val large = deals.state.value.orEmpty().map(DealItem::offerId).toSet()
            return smaller.state.value.orEmpty().filterNot { it.offerId in large }
        }

    fun refresh() {
        deals.load(keep = true)
        smaller.load(keep = true)
    }

    fun lookAgain() {
        deals.lookAgain()
        smaller.lookAgain()
    }

    private fun pager(shop: ShopContainer, small: Boolean) =
        Pager(viewModelScope, kept, if (small) "smaller" else "deals", DealItem::offerId) { cursor ->
            val page = shop.catalogue.deals(small, cursor)
            Page(page.items, page.nextCursor)
        }.load()
}

/** Prices at least 10% below their own usual price of the last 30 days, then the smaller drops. */
@Composable
fun DealsScreen(model: DealsModel, go: Go, onBack: () -> Unit) {
    val t = LocalTexts.current
    val deals = model.deals
    val state = rememberGridPlace(deals.whole && (deals.hasMore || model.smaller.whole))
    val arrival = rememberArrival(deals.state is Load.Waiting)
    val later = rememberArrival(model.smaller.state is Load.Waiting)
    Screen({ SearchBar(onSearch = { go(Route.Search()) }, onBack = onBack) }) {
        CardPage(deals.refreshing, model::refresh, state = state, lookAgain = model::lookAgain) {
            wide("title") { DealsTitle() }
            when (val now = deals.state) {
                Load.Waiting -> waitingCards()
                is Load.Failed -> wide("failed") { FailedState(now.error, { deals.load(); model.smaller.load() }) }
                is Load.Ready -> {
                    if (now.value.isEmpty()) {
                        wide("none") {
                            Tile { Text(t("deals.empty"), Modifier.padding(16.dp), style = Shop.type.lead) }
                        }
                    }
                    cards(now.value, arrival)
                    listEnd(deals)
                    val drops = model.drops
                    if (!deals.hasMore && drops.isNotEmpty()) {
                        wide("smaller") {
                            Column {
                                SectionTitle(t("deals.smaller"))
                                Text(t("deals.smallerIntro"), style = Shop.type.lead, color = Colours.inkSoft)
                            }
                        }
                        cards(drops, later)
                    }
                }
            }
        }
    }
    LoadMore(state, if (deals.hasMore) deals else model.smaller)
}

private fun LazyGridScope.cards(deals: List<DealItem>, arrival: State<Float>) {
    items(deals, key = { it.offerId }, contentType = { "card" }) { deal ->
        val to = Route.Product(deal.product.slug, offer = deal.offerId)
        ProductCard(deal.product, Modifier.arriving(arrival), to, cardWords(deal, LocalTexts.current))
    }
}

@Composable
private fun DealsTitle() {
    val t = LocalTexts.current
    var open by rememberSaveable { mutableStateOf(false) }
    Column {
        Text(t("deals.title"), style = Shop.type.title, modifier = Modifier.semantics { heading() })
        TextButton({ open = !open }, contentPadding = PaddingValues(0.dp)) {
            Text(t("shopUI.deals"), style = Shop.type.label, color = Colours.navyAction)
        }
        AnimatedVisibility(open) { Text(t("deals.intro"), style = Shop.type.lead, color = Colours.inkSoft) }
    }
}

class SaleModel(shop: ShopContainer, slug: String) : ViewModel() {
    val sale = Loader(viewModelScope) { shop.catalogue.sale(slug) }.load()
}

/** How long the sale still goes on, or when it starts, and the date. */
@Composable
private fun When(event: SaleEvent, onOver: () -> Unit) {
    val t = LocalTexts.current
    val (words, date) = when (event.status) {
        "upcoming" -> t("sale.startsIn") to event.startsAt
        "running" -> t("sale.endsIn") to event.endsAt
        else -> return Text(t("sale.ended"), style = Shop.type.lead, color = Colours.inkSoft)
    }
    Clock(words, date, Shop.type.bodyBold, Colours.ink, onOver)
    Text(formatDateTime(date, t.language, bs = true), style = Shop.type.lead, color = Colours.inkSoft)
    if (event.status == "upcoming") Text(t("sale.upcomingNote"), style = Shop.type.lead, color = Colours.inkSoft)
}

/** The offers of one festival sale. */
@Composable
fun SaleScreen(model: SaleModel, go: Go, onBack: () -> Unit) {
    val t = LocalTexts.current
    val arrival = rememberArrival(model.sale.state is Load.Waiting)
    Screen({ SearchBar(onSearch = { go(Route.Search()) }, onBack = onBack) }) {
        CardPage(model.sale.refreshing, model.sale::refresh, state = rememberGridPlace(model.sale.state is Load.Ready)) {
            when (val sale = model.sale.state) {
                Load.Waiting -> waitingCards()
                is Load.Failed -> wide("failed") { FailedState(sale.error, { model.sale.load() }) }
                is Load.Ready -> {
                    val event = sale.value.event
                    wide("title") {
                        Column(Modifier.arriving(arrival)) {
                            Text(
                                t.productName(event.nameEn, event.nameNe),
                                style = Shop.type.title,
                                modifier = Modifier.semantics { heading() },
                            )
                            When(event, onOver = model.sale::refresh)
                        }
                    }
                    if (sale.value.items.isEmpty()) {
                        wide("none") {
                            EmptyState(Icons.tag, t("sale.empty")) {
                                MainButton(t("sale.explore"), { go(Route.Deals) })
                            }
                        }
                    }
                    items(sale.value.items, key = { it.offerId }, contentType = { "card" }) { item ->
                        val to = Route.Product(item.product.slug, offer = item.offerId)
                        ProductCard(item.product, Modifier.arriving(arrival), to, cardWords(item, t))
                    }
                }
            }
        }
    }
}
