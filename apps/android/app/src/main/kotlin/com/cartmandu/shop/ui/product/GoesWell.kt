package com.cartmandu.shop.ui.product

import android.util.Log
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.cartmandu.shop.ShopContainer
import com.cartmandu.shop.data.DeliveryEstimate
import com.cartmandu.shop.data.GoesWith
import com.cartmandu.shop.data.Offer
import com.cartmandu.shop.data.ProductDetail
import com.cartmandu.shop.data.ProductImage
import com.cartmandu.shop.data.Task
import java.io.IOException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

/** One of the things that are bought together. */
class Thing(
    val slug: String,
    val nameEn: String,
    val nameNe: String?,
    val image: ProductImage?,
    val offerId: String,
    val sellerId: String,
    val price: Long,
    val fee: Long,
) {
    /** The product of the page itself. */
    constructor(product: ProductDetail, offer: Offer, estimate: DeliveryEstimate?) : this(
        product.slug, product.nameEn, product.nameNe, product.images.firstOrNull(), offer.id, offer.sellerId,
        price = offer.salePricePaisa ?: offer.pricePaisa,
        fee = estimate?.feePaisa ?: offer.deliveryFeePaisa,
    )

    constructor(other: GoesWith, estimate: DeliveryEstimate?) : this(
        other.product.slug, other.product.nameEn, other.product.nameNe, other.product.image, other.offerId, other.sellerId,
        price = other.pricePaisa,
        fee = estimate?.feePaisa ?: other.deliveryFeePaisa,
    )
}

/** What goes with a product, to put in the cart in one go (ADR 0045). */
@Stable
class GoesWell(private val scope: CoroutineScope, private val shop: ShopContainer, private val slug: String) {
    private var found by mutableStateOf<List<GoesWith>>(emptyList())
    private var estimates by mutableStateOf<Map<String, DeliveryEstimate>>(emptyMap())
    private var job: Job? = null

    val others: List<Thing> get() = found.map { Thing(it, estimates[it.offerId]) }

    /** Whether others bought them together, or the shop only thinks that they fit. */
    val bought: Boolean get() = found.all { it.reason == "bought_together" }

    /** Another size, seller or district: what was found stays until the new answer is here. */
    fun look(offer: Offer?, district: String?) {
        job?.cancel()
        if (offer == null || offer.stock <= 0) {
            found = emptyList()
            return
        }
        job = scope.launch {
            try {
                found = shop.catalogue.together(slug, offer.id)
                if (district != null && found.isNotEmpty()) {
                    estimates = shop.catalogue.estimates(district, found.map { it.offerId })
                }
            } catch (e: IOException) {
                Log.i("GoesWell", "The page does without it: ${e.message}")
            }
        }
    }

    private var without by mutableStateOf(emptySet<String>())

    fun ticked(thing: Thing) = thing.slug !in without

    fun tick(thing: Thing, on: Boolean) {
        without = if (on) without - thing.slug else without + thing.slug
        adding.forgetError()
    }

    val adding = Task(scope)

    /** The one that did not go in the cart, while [adding] has an error. */
    var refused by mutableStateOf<Thing?>(null)
        private set

    fun add(things: List<Thing>, onDone: () -> Unit) = adding.start {
        // One after the other: they all change the same cart.
        for (thing in things) {
            refused = thing
            shop.cart.add(thing.offerId, quantity = 1)
        }
        onDone()
    }
}
