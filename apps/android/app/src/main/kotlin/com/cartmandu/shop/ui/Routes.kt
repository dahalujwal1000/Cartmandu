package com.cartmandu.shop.ui

import androidx.compose.runtime.staticCompositionLocalOf
import com.cartmandu.shop.data.Address
import com.cartmandu.shop.rules.typed
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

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
    data class Products(
        val q: String? = null,
        val category: String? = null,
        val sort: String? = null,
        @SerialName("as_typed") val asTyped: Boolean = false,
    ) : Route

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

    /** With [collect] the buyer has said already that they will collect it. */
    @Serializable
    data class Checkout(val collect: Boolean = false) : Route

    /** The order is placed. [numbers]: one for every seller. The days between which it should come, and the
     *  [counter] where it is collected. */
    @Serializable
    data class Thanks(
        val numbers: List<String>,
        val earliest: String? = null,
        val latest: String? = null,
        val counter: String? = null,
    ) : Route

    @Serializable
    data class Order(val id: String) : Route

    @Serializable
    data class Receipt(val order: String) : Route

    @Serializable
    data class GiftSlip(val order: String) : Route

    /** Finds an order by its number, for somebody without an account. */
    @Serializable
    data object Track : Route

    @Serializable
    data object Wishlist : Route

    @Serializable
    data object News : Route

    @Serializable
    data object NewsSettings : Route

    @Serializable
    data object Details : Route

    @Serializable
    data object Password : Route

    @Serializable
    data object Addresses : Route

    /** Without an [id] a new address. [typed]: the fields of an old one as JSON, so that the form is
     *  filled in at once. */
    @Serializable
    data class AddressEdit(val id: String? = null, val typed: String? = null, val isDefault: Boolean? = null) : Route {
        constructor(address: Address) : this(address.id, Json.encodeToString(typed(address)), address.isDefault)
    }

    /** Help and what this app is. */
    @Serializable
    data object About : Route

    @Serializable
    data object Licences : Route

    /** [save]: the product whose heart was tapped. It is saved once somebody is signed in. */
    @Serializable
    data class SignIn(val save: String? = null) : Route

    @Serializable
    data class Search(val q: String? = null) : Route

    /** The page of a shop. */
    @Serializable
    data class Seller(val slug: String) : Route

    /** The same, from where only the [seller]'s number is known, and the [products] they sold. */
    @Serializable
    data class SellerOf(val seller: String, val products: List<String>) : Route

    /** One's own review of a product. */
    @Serializable
    data class Review(val slug: String, val nameEn: String, val nameNe: String? = null) : Route

    /** All questions about a product. [name]: the product's, if it is known. */
    @Serializable
    data class Questions(val slug: String, val name: String? = null) : Route

    /** The conversations with shops, one of them, and one that may not exist yet: about an [order], or
     *  with a [seller], whom one can ask about a [product]. [name]: the shop's. */
    @Serializable
    data object Talks : Route

    @Serializable
    data class Talk(val id: String) : Route

    @Serializable
    data class NewTalk(val name: String, val order: String? = null, val seller: String? = null, val product: String? = null) : Route

    @Serializable
    data object Deals : Route

    @Serializable
    data class Sale(val slug: String) : Route
}

/** Opens a screen. */
typealias Go = (Route) -> Unit

/** For a small part on many screens, such as the heart on every card. */
val LocalGo = staticCompositionLocalOf<Go> { error("No screens") }
