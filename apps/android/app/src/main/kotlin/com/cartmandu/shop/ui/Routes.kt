package com.cartmandu.shop.ui

import kotlinx.serialization.Serializable

/** The screens of the app. What is in the brackets also comes from links to the shop (AppFrame.kt). */
@Serializable
sealed interface Route {
    @Serializable
    data object Home : Route

    @Serializable
    data object Categories : Route

    @Serializable
    data object Cart : Route

    @Serializable
    data object Orders : Route

    @Serializable
    data object Account : Route

    /** A list: what was searched for, a category, or everything. */
    @Serializable
    data class Products(val q: String? = null, val category: String? = null, val sort: String? = null) : Route

    /** [offer] is the seller's offer that was tapped, [variant] or [size] what to choose at once. */
    @Serializable
    data class Product(
        val slug: String,
        val offer: String? = null,
        val variant: String? = null,
        val size: String? = null,
    ) : Route

    /** The cart opened from a product: Back leads there. */
    @Serializable
    data object CartNow : Route

    @Serializable
    data object Checkout : Route

    /** The order is placed. [numbers]: one for every seller. */
    @Serializable
    data class Thanks(val number: String, val numbers: List<String>) : Route

    @Serializable
    data class Order(val id: String) : Route

    /** Finds an order by its number, for somebody without an account. */
    @Serializable
    data object Track : Route

    @Serializable
    data object SignIn : Route

    @Serializable
    data class Search(val q: String? = null) : Route

    @Serializable
    data object Deals : Route

    @Serializable
    data class Sale(val slug: String) : Route
}

/** Opens a screen. */
typealias Go = (Route) -> Unit
