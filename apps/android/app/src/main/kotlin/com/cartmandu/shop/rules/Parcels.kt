package com.cartmandu.shop.rules

import com.cartmandu.shop.data.Cart
import com.cartmandu.shop.data.CartItem
import com.cartmandu.shop.data.DeliveryEstimate

private val CANT_BE_SENT = setOf("unavailable", "out_of_stock")

/** What one seller sends: all of it in one parcel, for the highest of its fees and in the longest of its times,
 *  and cash is taken only if it is for all of it. The server counts the same way. */
data class Parcel(val feePaisa: Long, val daysMin: Int, val daysMax: Int, val cash: Boolean)

/** What the buyer orders of it. */
val List<CartItem>.ordered: List<CartItem> get() = filter { it.selected && it.issue !in CANT_BE_SENT }

/** By seller, without those that nothing is ordered from. Null while delivery isn't known for one of the things. */
fun parcels(cart: Cart, terms: (offer: String) -> DeliveryEstimate?): Map<String, Parcel>? =
    cart.groups.filter { it.items.ordered.isNotEmpty() }.associate { group ->
        val all = group.items.ordered.map { terms(it.offerId) ?: return null }
        group.sellerId to Parcel(all.maxOf { it.feePaisa }, all.maxOf { it.daysMin }, all.maxOf { it.daysMax }, all.all { it.codAvailable })
    }

val Map<String, Parcel>.feePaisa: Long get() = values.sumOf { it.feePaisa }

/** What it costs to bring the same parcels to a counter: [off] less for each, but never less than nothing. */
fun Map<String, Parcel>.feeAtCounter(off: Long): Long = values.sumOf { (it.feePaisa - off).coerceAtLeast(0) }
