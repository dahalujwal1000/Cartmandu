package com.cartmandu.shop.ui.wishlist

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.mutableStateSetOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.cartmandu.shop.ShopContainer
import com.cartmandu.shop.data.ProductSummary
import com.cartmandu.shop.data.Task
import com.cartmandu.shop.data.WishlistItem
import com.cartmandu.shop.data.value
import com.cartmandu.shop.rules.cheapestFirst
import com.cartmandu.shop.rules.hasChoice

class WishlistModel(private val shop: ShopContainer) : ViewModel() {
    val wishes = shop.wishes
    private var before by mutableStateOf<List<WishlistItem>>(emptyList())

    /** One that is taken off stays in its place until the buyer leaves the page: the others don't
     *  move under the finger, and a wrong tap can be taken back. */
    val rows: List<WishlistItem>
        get() {
            val now = wishes.state.value?.items.orEmpty().associateBy { it.product.slug }
            val known = before.mapTo(mutableSetOf()) { it.product.slug }
            // One that is just being taken off, on the page before this one, is not new here.
            val new = now.values.filter { it.product.slug !in known && wishes.isSaved(it.product.slug) }
            return new + before.map { now[it.product.slug] ?: it }
        }

    private val tasks = mutableMapOf<String, Task>()
    private val added = mutableStateSetOf<String>()

    /** As long as the list is in front. */
    suspend fun follow() {
        wishes.lookAgain()
        snapshotFlow { wishes.state.value }.collect { before = rows }
    }

    fun refresh() {
        before = emptyList()
        wishes.refresh()
    }

    /** What the button under one product is doing. */
    fun task(slug: String): Task = tasks.getOrPut(slug) { Task(viewModelScope) }

    fun isInCart(slug: String) = slug in added

    /** The offer behind the price on the card. [onChoose]: there is a size to choose first, or it was
     *  sold in the meantime. */
    fun add(product: ProductSummary, onChoose: () -> Unit) = task(product.slug).start {
        val variants = shop.catalogue.product(product.slug).variants
        val best = if (hasChoice(variants)) null else cheapestFirst(variants.firstOrNull()?.offers.orEmpty()).firstOrNull()
        if (best == null || best.stock <= 0) {
            onChoose()
        } else {
            shop.cart.add(best.id, 1)
            added += product.slug
        }
    }

    fun tellWhenBack(product: ProductSummary, wanted: Boolean) =
        task(product.slug).start { wishes.tellWhenBack(product.slug, wanted) }
}
