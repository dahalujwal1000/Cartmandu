package com.cartmandu.shop.ui.cart

import androidx.compose.runtime.mutableStateMapOf
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.cartmandu.shop.ShopContainer
import com.cartmandu.shop.data.CartItem
import com.cartmandu.shop.data.ChangeItem
import com.cartmandu.shop.data.Loader
import com.cartmandu.shop.data.SavedItem
import com.cartmandu.shop.data.Task
import java.io.IOException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** Several taps on "One more" become one request. */
private const val MORE_TAPS_MS = 400L
private const val POPULAR = 8

class CartModel(private val shop: ShopContainer) : ViewModel() {
    val cart = shop.cart
    val delivery = shop.cartDelivery

    /** For an empty cart. */
    val popular = Loader(viewModelScope) { shop.catalogue.recommended(shop.prefs.viewed, POPULAR).items }

    /** What the buyer has tapped, until the server's answer is here. */
    private val wanted = mutableStateMapOf<String, ChangeItem>()
    private val sending = mutableMapOf<String, Job>()
    private val lines = mutableMapOf<String, Task>()

    init {
        cart.load()
    }

    /** What is going on with one line, and what went wrong with it. */
    fun line(id: String): Task = lines.getOrPut(id) { Task(viewModelScope) }

    /** The total is not right before everything that was tapped has arrived. */
    val settled: Boolean get() = wanted.isEmpty()

    fun quantity(item: CartItem): Int = wanted[item.id]?.quantity ?: item.quantity

    fun ticked(item: CartItem): Boolean = wanted[item.id]?.selected ?: item.selected

    fun setQuantity(item: CartItem, quantity: Int) =
        want(item, ChangeItem(quantity, wanted[item.id]?.selected), MORE_TAPS_MS)

    fun tick(item: CartItem, on: Boolean) =
        want(item, ChangeItem(wanted[item.id]?.quantity, on), 0)

    /** Pulled down: the cart stays until the new answers are here. */
    fun refresh() {
        cart.refresh()
        delivery.again()
    }

    fun tickAll(items: List<CartItem>, on: Boolean) = items.filter { ticked(it) != on }.forEach { tick(it, on) }

    private fun want(item: CartItem, change: ChangeItem, after: Long) {
        wanted[item.id] = change
        sending[item.id]?.cancel()
        sending[item.id] = viewModelScope.launch {
            delay(after)
            line(item.id).free()
            line(item.id).start {
                try {
                    cart.change(item, change.quantity, change.selected)
                } finally {
                    // Another tap in the meantime has a request of its own.
                    if (wanted[item.id] == change) wanted.remove(item.id)
                }
            }
        }
    }

    fun remove(item: CartItem, onDone: () -> Unit) {
        // How many there should be does not matter any more.
        sending.remove(item.id)?.cancel()
        wanted.remove(item.id)
        viewModelScope.launch {
            line(item.id).free()
            line(item.id).start {
                cart.remove(item)
                onDone()
            }
        }
    }

    fun putBack(item: CartItem, onFailed: (IOException) -> Unit) {
        viewModelScope.launch {
            try {
                cart.putBack(item)
            } catch (e: IOException) {
                onFailed(e)
            }
        }
    }

    fun saveForLater(item: CartItem) = line(item.id).start { cart.saveForLater(item) }

    fun moveToCart(item: SavedItem) = line(item.id).start { cart.moveToCart(item) }

    fun remove(item: SavedItem) = line(item.id).start { cart.remove(item) }
}
