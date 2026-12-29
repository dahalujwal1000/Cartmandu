package com.cartmandu.shop.data

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import java.io.IOException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

/** The cart, the same one on every screen. The server keeps it and sends it back whole after every
 *  change. A change goes on when its screen is left, and they go one after the other: two at once
 *  could come back in the wrong order. */
class CartKeeper(private val api: Api, private val box: TokenBox, private val scope: CoroutineScope) {
    var state: Load<Cart> by mutableStateOf(Load.Waiting)
        private set
    var refreshing by mutableStateOf(false)
        private set

    /** For the number on the tab. */
    val count: Int get() = state.value?.itemCount ?: 0

    /** How often something was put in, for the hop of that number. */
    var added by mutableIntStateOf(0)
        private set

    private val turn = Mutex()
    private var reading: Job? = null

    fun load() {
        if (state is Load.Failed) state = Load.Waiting
        read()
    }

    fun refresh() {
        refreshing = true
        read()
    }

    /** Somebody else is at the phone now: their cart, and not for a moment the last one's. */
    fun startOver() {
        state = Load.Waiting
        read()
    }

    private fun read() {
        reading?.cancel()
        reading = scope.launch {
            try {
                turn.withLock {
                    state = Load.Ready(if (state is Load.Waiting) oldThenNew(::ask) { state = Load.Ready(it) } else ask())
                }
            } catch (e: IOException) {
                if (state !is Load.Ready) state = Load.Failed(e)
            }
            refreshing = false
        }
    }

    /** A new visitor has no cart at the server yet, so there is nothing to wait for. */
    private suspend fun ask(): Cart {
        val stranger = withContext(Dispatchers.IO) { box.now == Tokens() }
        return if (stranger) Cart() else api.get(Cart.serializer(), "/cart")
    }

    /** With [buyNow] the line gets this quantity and is the only one ticked for checkout. */
    suspend fun add(offerId: String, quantity: Int, buyNow: Boolean = false): Cart =
        change { api.send(Cart.serializer(), "POST", "/cart/items", AddItem(offerId, quantity, buyNow)) }.also { added++ }

    suspend fun change(item: CartItem, quantity: Int? = null, selected: Boolean? = null): Cart =
        change { api.send(Cart.serializer(), "PATCH", "/cart/items/${item.id}", ChangeItem(quantity, selected)) }

    suspend fun remove(item: CartItem): Cart =
        change { api.change(Cart.serializer(), "DELETE", "/cart/items/${item.id}") }

    /** The same offer again, and not ticked if it was not. */
    suspend fun putBack(item: CartItem) {
        val line = add(item.offerId, item.quantity).items.firstOrNull { it.offerId == item.offerId }
        if (line != null && !item.selected) change(line, selected = false)
    }

    suspend fun saveForLater(item: CartItem): Cart =
        change { api.change(Cart.serializer(), "POST", "/cart/items/${item.id}/save") }

    suspend fun moveToCart(item: SavedItem): Cart =
        change { api.change(Cart.serializer(), "POST", "/cart/saved/${item.id}/move-to-cart") }

    suspend fun remove(item: SavedItem): Cart =
        change { api.change(Cart.serializer(), "DELETE", "/cart/saved/${item.id}") }

    /** What was in a finished order, at today's prices, as far as it can still be had. */
    suspend fun buyAgain(orderId: String): BuyAgainResult = change(BuyAgainResult::cart) {
        api.change(BuyAgainResult.serializer(), "POST", "/orders/$orderId/buy-again")
    }

    private suspend fun change(ask: suspend () -> Cart): Cart = change({ it }, ask)

    private suspend fun <T> change(cart: (T) -> Cart, ask: suspend () -> T): T =
        scope.async { turn.withLock { ask().also { state = Load.Ready(cart(it)) } } }.await()
}
