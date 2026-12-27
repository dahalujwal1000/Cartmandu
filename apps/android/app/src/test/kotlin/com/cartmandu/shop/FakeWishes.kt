package com.cartmandu.shop

import com.cartmandu.shop.data.Wishlist
import com.cartmandu.shop.data.WishlistChange
import com.cartmandu.shop.data.WishlistItem
import com.cartmandu.shop.data.shopJson
import java.util.concurrent.CopyOnWriteArrayList
import mockwebserver3.MockResponse
import mockwebserver3.RecordedRequest

/** The saved products of the [FakeShop]'s only buyer. */
class FakeWishes(private val shop: FakeShop) {
    val items = CopyOnWriteArrayList<WishlistItem>()

    /** What was asked for, in the order it came: "PUT khukuri". */
    val sent = CopyOnWriteArrayList<String>()

    /** How long a change takes. */
    @Volatile var changeMs = 0L

    @Volatile var full = false

    fun item(slug: String, change: WishlistItem.() -> WishlistItem = { this }): WishlistItem {
        val product = listOf(shop.shoes, shop.khukuri).first { it.slug == slug }
        return WishlistItem(product, product.bestPricePaisa, wantsStockAlert = false).change()
    }

    fun answer(path: String, request: RecordedRequest): MockResponse? {
        if (!path.startsWith("/wishlist")) return null
        if (request.headers["Authorization"] == null) return refusal(401, "not_authenticated")
        val slug = path.removePrefix("/wishlist").removePrefix("/")
        if (slug.isEmpty()) return json(Wishlist(items.toList(), 100))
        Thread.sleep(changeMs)
        sent += "${request.method} $slug"
        val at = items.indexOfFirst { it.product.slug == slug }
        when (request.method) {
            "PUT" -> if (full) {
                return refusal(409, "wishlist_full")
            } else if (at < 0) {
                items.add(0, item(slug))
            }
            "DELETE" -> if (at >= 0) items.removeAt(at)
            else -> {
                val wanted = shopJson.decodeFromString<WishlistChange>(request.body?.utf8().orEmpty())
                items[at] = items[at].copy(wantsStockAlert = wanted.wantsStockAlert)
            }
        }
        return json(Wishlist(items.toList(), 100))
    }
}
