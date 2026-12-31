package com.cartmandu.shop.ui.home

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.cartmandu.shop.ShopContainer
import com.cartmandu.shop.data.DealItem
import com.cartmandu.shop.data.Glimpse
import com.cartmandu.shop.data.Load
import com.cartmandu.shop.data.Loader
import com.cartmandu.shop.data.Page
import com.cartmandu.shop.data.Pager
import com.cartmandu.shop.data.ProductQuery
import com.cartmandu.shop.data.ProductSummary
import com.cartmandu.shop.data.Recommendation
import com.cartmandu.shop.data.value
import java.time.Instant
import java.time.OffsetDateTime

private const val PICKED = 8

/** A row to swipe, and some more, because products of the rows above are left out. */
private const val ROW = 8
private const val ASKED_FOR_ROW = 16
const val CRAFTS = "nepali-handicrafts"

/** The banners, in their order: the category and the words for it ("home.hero.devices.title"). */
val COLLECTIONS = listOf(
    CRAFTS to "home.hero",
    "electronic-devices" to "home.hero.devices",
    "womens-fashion" to "home.hero.fashion",
    "home-lifestyle" to "home.hero.home",
)

class HomeModel(private val shop: ShopContainer, kept: SavedStateHandle) : ViewModel() {
    private val catalogue = shop.catalogue

    /** The buyer's own list: it may repeat what another row shows. */
    val recent: List<Glimpse> get() = shop.prefs.recent

    val picked = Loader(viewModelScope) { catalogue.recommended(shop.prefs.viewed, PICKED).items }.load()

    private val dealsAnswer = Loader(viewModelScope) {
        catalogue.deals(limit = ASKED_FOR_ROW).items.filter { it.product.inStock }
    }.load()

    /** For the first banner and for the row "Made in Nepal". */
    private val craftsAnswer = collection(CRAFTS)
    private val others = COLLECTIONS.drop(1).associate { (slug, _) -> slug to collection(slug) }

    val sale = Loader(viewModelScope) {
        val now = Instant.now()
        catalogue.sales().firstOrNull { it.status == "running" && OffsetDateTime.parse(it.endsAt).toInstant() > now }
    }.load()

    /** Which of the tiles for women, men and children there are. */
    val categories = Loader(viewModelScope) { catalogue.categories() }.load()

    val newest = Pager(viewModelScope, kept, "newest", ProductSummary::id) { cursor ->
        val page = catalogue.products(ProductQuery(sort = "newest"), cursor)
        Page(page.items, page.nextCursor)
    }.load()

    /** No product comes twice on the page: the first row that has it keeps it. */
    val deals: List<DealItem>
        get() {
            val above = ids(picked.value.orEmpty().map(Recommendation::product))
            return dealsAnswer.value.orEmpty().filter { it.product.id !in above }.take(ROW)
        }

    val crafts: List<ProductSummary>
        get() {
            val above = ids(picked.value.orEmpty().map(Recommendation::product)) + ids(deals.map(DealItem::product))
            return craftsAnswer.value.orEmpty().filter { it.id !in above }.take(ROW)
        }

    val arrivals: List<ProductSummary>
        get() {
            val above = ids(picked.value.orEmpty().map(Recommendation::product)) +
                ids(deals.map(DealItem::product)) + ids(crafts)
            return newest.state.value.orEmpty().filter { it.id !in above }
        }

    /** No row comes in any more above the new arrivals: a place on the page can be found again. */
    val settled: Boolean
        get() = newest.whole && listOf(picked, dealsAnswer, craftsAnswer, categories).none { it.state is Load.Waiting }

    val refreshing: Boolean get() = picked.refreshing

    fun photos(collection: String): List<ProductSummary> =
        (if (collection == CRAFTS) craftsAnswer else others.getValue(collection)).value.orEmpty()

    /** After a failure: boxes instead of the error. */
    fun retry() {
        picked.load()
        refresh()
    }

    fun refresh() {
        picked.refresh()
        dealsAnswer.refresh()
        craftsAnswer.refresh()
        sale.refresh()
        categories.refresh()
        newest.load(keep = true)
    }

    /** The same without a sign of it, and without cutting the list to its first page. */
    fun lookAgain() {
        for (row in listOf(picked, dealsAnswer, craftsAnswer, sale, categories)) row.lookAgain()
        newest.lookAgain()
    }

    private fun collection(slug: String) = Loader(viewModelScope) {
        catalogue.products(ProductQuery(category = slug, sort = "rating"), limit = ASKED_FOR_ROW).items
            .filter { it.inStock && it.image != null }
    }.load()

    private fun ids(products: List<ProductSummary>) = products.mapTo(mutableSetOf()) { it.id }
}
