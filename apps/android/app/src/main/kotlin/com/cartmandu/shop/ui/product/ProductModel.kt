package com.cartmandu.shop.ui.product

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.SavedStateHandleSaveableApi
import androidx.lifecycle.viewmodel.compose.saveable
import com.cartmandu.shop.ShopContainer
import com.cartmandu.shop.data.Cart
import com.cartmandu.shop.data.DeliveryTerms
import com.cartmandu.shop.data.Glimpse
import com.cartmandu.shop.data.Load
import com.cartmandu.shop.data.Loader
import com.cartmandu.shop.data.Offer
import com.cartmandu.shop.data.ProductDetail
import com.cartmandu.shop.data.Task
import com.cartmandu.shop.data.Terms
import com.cartmandu.shop.data.Variant
import com.cartmandu.shop.data.value
import com.cartmandu.shop.rules.NoCash
import com.cartmandu.shop.rules.PickedOffers
import com.cartmandu.shop.rules.delivered
import com.cartmandu.shop.rules.hasChoice
import com.cartmandu.shop.rules.inSize
import com.cartmandu.shop.rules.noCash
import com.cartmandu.shop.rules.pickOffers
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.questions.QuestionList
import com.cartmandu.shop.ui.reviews.ReviewList
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.launch

private const val SIMILAR = 8

/** The server's limit for one line of the cart. */
private const val MAX_QUANTITY = 10

@OptIn(SavedStateHandleSaveableApi::class)
class ProductModel(private val shop: ShopContainer, kept: SavedStateHandle, private val route: Route.Product) : ViewModel() {
    val glimpse = shop.glimpse?.takeIf { it.slug == route.slug }

    val product = Loader(viewModelScope) {
        shop.catalogue.product(route.slug).also { shop.prefs.looked(Glimpse(it)) }
    }.load()

    val delivery = DeliveryTerms(viewModelScope, shop) { product.value?.variants.orEmpty().flatMap { it.offers }.map { it.id } }

    val similar = Loader(viewModelScope) { shop.catalogue.similar(route.slug, SIMILAR).items }.load()

    val reviews = ReviewList(viewModelScope, kept, shop, route.slug)
    val questions = QuestionList(viewModelScope, kept, shop, route.slug)
    val goesWell = GoesWell(viewModelScope, kept, shop, route.slug)

    /** No part comes in any more between the others: a place on the page can be found again. */
    val settled: Boolean
        get() = goesWell.answered && similar.state !is Load.Waiting &&
            listOf(reviews.items, questions.items).all { it.whole || it.state is Load.Failed }

    init {
        // The stars at the top come with the product.
        viewModelScope.launch { snapshotFlow { shop.reviews.changes }.drop(1).collect { product.lookAgain() } }
    }

    /** Pulled down: the page stays until the new answers are here. */
    fun refresh() {
        product.refresh()
        askForDelivery()
        similar.load()
        reviews.refresh()
        questions.items.load(keep = true)
    }

    /** The connection is back: price and stock can have changed, and so can the district. */
    fun lookAgain() {
        product.lookAgain()
        askForDelivery()
    }

    fun askForDelivery() {
        delivery.again()
        goesWell.delivery.again()
    }

    /** Without internet nothing came, so all of it is asked for again. */
    fun retry() {
        product.load()
        similar.load()
        reviews.retry()
        questions.items.load()
    }

    private var chosenId by kept.saveable { mutableStateOf(route.variant) }

    /** A size from a search counts until the buyer chooses one. */
    private var size by kept.saveable { mutableStateOf(route.size) }

    /** Null while the buyer still has to choose. The shop never does it for them. */
    fun chosen(product: ProductDetail): Variant? = when {
        !hasChoice(product.variants) -> product.variants.firstOrNull()
        else -> product.variants.firstOrNull { it.id == chosenId } ?: inSize(product.variants, size)
    }

    fun choose(variant: Variant) {
        chosenId = variant.id
        size = null
        choiceMissing = false
        adding.forgetError()
    }

    /** An offer of the seller to buy from: from a sale card, or tapped on the page. Null: the cheapest. */
    private var sellersOffer by kept.saveable { mutableStateOf(route.offer) }

    fun buyFrom(offer: Offer) {
        sellersOffer = offer.id
        adding.forgetError()
    }

    /** Pieces to buy. Another size can have less in stock, so ask [quantity] what counts. */
    private var wanted by kept.saveable { mutableIntStateOf(1) }

    fun most(product: ProductDetail): Int {
        val stock = offers(product).best?.stock ?: 0
        // Before a size is chosen nobody knows its stock.
        return if (needsChoice(product)) MAX_QUANTITY else stock.coerceIn(1, MAX_QUANTITY)
    }

    fun quantity(product: ProductDetail): Int = wanted.coerceAtMost(most(product))

    fun want(quantity: Int) {
        wanted = quantity
    }

    fun needsChoice(product: ProductDetail): Boolean = hasChoice(product.variants) && chosen(product) == null

    /** Set by a tap on a button that needs a size first. */
    var choiceMissing by mutableStateOf(false)
        private set

    fun askForChoice() {
        choiceMissing = true
    }

    /** Nobody buys on a guess: with a district chosen, the shop has to say first what delivery there is like. */
    fun sure(offer: Offer): Boolean = delivery.about(offer.id).let { it == Terms.NO_DISTRICT || it == Terms.CONFIRMED }

    /** The app takes cash only, so without it there is nothing to buy with. */
    fun noCash(offer: Offer): NoCash? = noCash(offer.codAvailable, delivery[offer.id]?.codAvailable)

    /** The cheapest who takes cash at this door or, if nobody does, who takes it at all: a counter can be
     *  somewhere else. */
    fun cashSeller(product: ProductDetail): Offer? {
        val forCash = offers(product).offers.filter { it.stock > 0 && it.codAvailable }
        return forCash.firstOrNull { noCash(it) == null } ?: forCash.firstOrNull()
    }

    val adding = Task(viewModelScope)

    /** [buyNow]: this line gets the quantity and is the only one ticked for checkout. */
    fun add(product: ProductDetail, buyNow: Boolean, onDone: (Cart, Offer) -> Unit) {
        val offer = offers(product).best ?: return
        val quantity = quantity(product)
        adding.start { onDone(shop.cart.add(offer.id, quantity, buyNow), offer) }
    }

    fun price(offer: Offer): Long = delivered(offer, delivery[offer.id])

    fun offers(product: ProductDetail): PickedOffers =
        pickOffers(product.variants, chosen(product), sellersOffer, ::price)

    /** Whether one seller's offer was asked for. */
    val fromOffer: Boolean get() = sellersOffer != null
}
