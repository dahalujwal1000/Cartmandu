package com.cartmandu.shop.ui.product

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.cartmandu.shop.ShopContainer
import com.cartmandu.shop.data.DeliveryEstimate
import com.cartmandu.shop.data.Load
import com.cartmandu.shop.data.Loader
import com.cartmandu.shop.data.Offer
import com.cartmandu.shop.data.Page
import com.cartmandu.shop.data.Pager
import com.cartmandu.shop.data.ProductDetail
import com.cartmandu.shop.data.RatingSummary
import com.cartmandu.shop.data.Review
import com.cartmandu.shop.data.Variant
import com.cartmandu.shop.rules.PickedOffers
import com.cartmandu.shop.rules.delivered
import com.cartmandu.shop.rules.hasChoice
import com.cartmandu.shop.rules.inSize
import com.cartmandu.shop.rules.pickOffers
import com.cartmandu.shop.ui.Route
import java.io.IOException
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

private const val SIMILAR = 8

class ProductModel(private val shop: ShopContainer, private val route: Route.Product) : ViewModel() {
    /** Delivery to the chosen district by offer; nothing until a district is chosen. */
    var estimates by mutableStateOf<Map<String, DeliveryEstimate>>(emptyMap())
        private set
    val district: String? get() = shop.prefs.district
    private var job: Job? = null

    val product = Loader(viewModelScope) {
        shop.catalogue.product(route.slug).also {
            shop.prefs.looked(it.slug)
            estimate(it, shop.prefs.district)
        }
    }.load()

    val similar = Loader(viewModelScope) { shop.catalogue.similar(route.slug, SIMILAR).items }.load()

    var rating by mutableStateOf<RatingSummary?>(null)
        private set
    val reviews = Pager(viewModelScope, Review::id) { cursor ->
        val page = shop.catalogue.reviews(route.slug, "helpful", rating = null, offset = cursor?.toInt() ?: 0)
        rating = page.summary
        Page(page.items, page.nextOffset?.toString())
    }.load()

    /** Without internet nothing came, so all of it is asked for again. */
    fun retry() {
        product.load()
        similar.load()
        reviews.load()
    }

    private var chosenId by mutableStateOf(route.variant)

    /** A size from a search counts until the buyer chooses one. */
    private var size by mutableStateOf(route.size)

    /** Null while the buyer still has to choose. The shop never does it for them. */
    fun chosen(product: ProductDetail): Variant? = when {
        !hasChoice(product.variants) -> product.variants.firstOrNull()
        else -> product.variants.firstOrNull { it.id == chosenId } ?: inSize(product.variants, size)
    }

    fun choose(variant: Variant) {
        chosenId = variant.id
        size = null
    }

    fun price(offer: Offer): Long = delivered(offer, estimates[offer.id])

    fun offers(product: ProductDetail): PickedOffers =
        pickOffers(product.variants, chosen(product), route.offer, ::price)

    /** Whether the page was opened from one seller's offer. */
    val fromOffer: Boolean get() = route.offer != null

    fun deliverTo(district: String) {
        shop.prefs.district = district
        (product.state as? Load.Ready)?.let { estimate(it.value, district) }
    }

    private fun estimate(product: ProductDetail, district: String?) {
        job?.cancel()
        val offers = product.variants.flatMap { it.offers }.map { it.id }
        if (district == null || offers.isEmpty()) return
        job = viewModelScope.launch {
            // Without an answer the page keeps the sellers' own estimates, and says that they are.
            estimates = try {
                shop.catalogue.estimates(district, offers)
            } catch (_: IOException) {
                emptyMap()
            }
        }
    }
}
