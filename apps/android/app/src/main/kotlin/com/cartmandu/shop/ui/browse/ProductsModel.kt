package com.cartmandu.shop.ui.browse

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.setValue
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.SavedStateHandleSaveableApi
import androidx.lifecycle.viewmodel.compose.saveable
import com.cartmandu.shop.ShopContainer
import com.cartmandu.shop.data.Category
import com.cartmandu.shop.data.Loader
import com.cartmandu.shop.data.Page
import com.cartmandu.shop.data.Pager
import com.cartmandu.shop.data.ProductPage
import com.cartmandu.shop.data.ProductQuery
import com.cartmandu.shop.data.ProductSummary
import com.cartmandu.shop.data.value
import com.cartmandu.shop.ui.Route
import kotlinx.serialization.json.Json

private val BROWSE_SORTS = listOf("newest", "rating", "discount", "price_asc", "price_desc", "name")

/** "Best match" only means something with a search. */
private const val BEST_MATCH = "relevance"

/** How many filters are on, for the number on the button. */
fun ProductQuery.filtersOn(): Int = brands.size + sizes.size +
    listOfNotNull(minPricePaisa ?: maxPricePaisa, minRating, minDiscount).size

/** To keep it while Android has closed the app in the background. */
val QUERY_SAVER = Saver<ProductQuery, String>({ Json.encodeToString(it) }, { Json.decodeFromString<ProductQuery>(it) })

fun ProductQuery.withoutFilters() =
    copy(
        brands = emptyList(), sizes = emptyList(),
        minPricePaisa = null, maxPricePaisa = null, minRating = null, minDiscount = null,
    )

/** A list of products: a search, a category, a shop or everything, with its filters and order. */
@OptIn(SavedStateHandleSaveableApi::class)
class ProductsModel(shop: ShopContainer, kept: SavedStateHandle, start: ProductQuery) : ViewModel() {
    constructor(shop: ShopContainer, kept: SavedStateHandle, route: Route.Products) :
        this(shop, kept, ProductQuery(route.q, route.asTyped, route.category, route.sort))

    val sorts = if (start.q == null) BROWSE_SORTS else listOf(BEST_MATCH) + BROWSE_SORTS

    var query by kept.saveable(stateSaver = QUERY_SAVER) {
        mutableStateOf(start.copy(sort = start.sort?.takeIf { it in sorts } ?: sorts.first()))
    }
        private set

    /** The first page also names the brands and sizes that can be filtered by, and says how well
     *  the search was met. The old ones stay while the next results load. */
    var first by mutableStateOf<ProductPage?>(null)
        private set

    val categories = Loader(viewModelScope) { shop.catalogue.categories() }.load()

    val products = Pager(viewModelScope, kept, "products", ProductSummary::id) { cursor ->
        val page = shop.catalogue.products(query, cursor)
        if (cursor == null) first = page
        Page(page.items, page.nextCursor)
    }.load()

    /** The chosen category and the main one it belongs to. */
    val place: Pair<Category, Category>?
        get() = categories.state.value.orEmpty().firstNotNullOfOrNull { main ->
            (listOf(main) + main.children).firstOrNull { it.slug == query.category }?.let { it to main }
        }

    fun retry() {
        products.load()
        categories.load()
    }

    fun change(next: ProductQuery) {
        if (next == query) return
        query = next
        products.change()
    }
}
