package com.cartmandu.shop.ui.browse

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.cartmandu.shop.ShopContainer
import com.cartmandu.shop.data.Category
import com.cartmandu.shop.data.DealItem
import com.cartmandu.shop.data.Loader
import com.cartmandu.shop.data.ProductQuery
import com.cartmandu.shop.data.ProductSummary
import com.cartmandu.shop.ui.home.CRAFTS

/** Under the parts of a category stand its newest products; deals and "All products" have nothing else. */
private const val NEWEST = 4
private const val PRODUCTS = 8

/** What one entry of the rail leads to. No category has a "#" in its address. */
sealed interface Aisle {
    val key: String

    data object Deals : Aisle {
        override val key = "#deals"
    }

    data class Main(val category: Category) : Aisle {
        override val key = category.slug
    }

    data object Everything : Aisle {
        override val key = "#everything"
    }
}

/** Deals, what is made in Nepal, the others as the shop sorts them, and everything. */
fun aisles(categories: List<Category>): List<Aisle> {
    val (crafts, others) = categories.partition { it.slug == CRAFTS }
    return listOf(Aisle.Deals) + (crafts + others).map(Aisle::Main) + Aisle.Everything
}

/** The page opens on a category, not on the deals. */
fun List<Aisle>.chosen(key: String?): Aisle = firstOrNull { it.key == key } ?: this[1]

/** The parts of a category, the fullest first. A shop that doesn't count keeps its own order. */
val Category.fullestFirst: List<Category> get() = children.sortedByDescending { it.productCount ?: 0 }

/** A product on the right, and the deal that it is shown for. */
data class OnShelf(val product: ProductSummary, val deal: DealItem? = null)

class CategoriesModel(shop: ShopContainer) : ViewModel() {
    private val catalogue = shop.catalogue
    val categories = Loader(viewModelScope) { catalogue.categories() }.load()

    private val shelves = mutableMapOf<String, Loader<List<OnShelf>>>()

    /** The products beside the rail. What was loaded once is there at once. */
    fun shelf(aisle: Aisle): Loader<List<OnShelf>> =
        shelves.getOrPut(aisle.key) { Loader(viewModelScope) { products(aisle) } }

    private suspend fun products(aisle: Aisle): List<OnShelf> = when (aisle) {
        Aisle.Deals -> catalogue.deals(limit = PRODUCTS).items.map { OnShelf(it.product, it) }
        is Aisle.Main -> newest(aisle.category.slug, NEWEST)
        Aisle.Everything -> newest(null, PRODUCTS)
    }

    private suspend fun newest(category: String?, most: Int): List<OnShelf> =
        catalogue.products(ProductQuery(category = category, sort = "newest"), limit = most).items.take(most).map { OnShelf(it) }
}
