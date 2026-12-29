package com.cartmandu.shop.ui.orders

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.SavedStateHandleSaveableApi
import androidx.lifecycle.viewmodel.compose.saveable
import com.cartmandu.shop.ShopContainer
import com.cartmandu.shop.data.OrderSummary
import com.cartmandu.shop.data.Pager
import com.cartmandu.shop.data.value
import com.cartmandu.shop.rules.orderRank
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch

private const val TYPING_MS = 250L
private const val UNPAID_MS = 60_000L
private const val MOST_LETTERS = 160

@OptIn(SavedStateHandleSaveableApi::class)
class OrdersModel(shop: ShopContainer, kept: SavedStateHandle) : ViewModel() {
    var search by kept.saveable { mutableStateOf("") }
        private set
    var status by kept.saveable { mutableStateOf<String?>(null) }
        private set
    private var typing: Job? = null

    /** With one order there is nothing to search. Once shown, the field stays: somebody may be typing. */
    var searchable by kept.saveable { mutableStateOf(false) }
        private set

    val orders = Pager(viewModelScope, kept, "orders", OrderSummary::id) { cursor ->
        shop.orders.list(search.trim(), status, cursor).also { if (it.items.size > 1 || it.next != null) searchable = true }
    }
    val buyAgain = BuyAgain(shop.cart, viewModelScope)

    /** A rider at the door first, then what is still moving. */
    val rows: List<OrderSummary> get() = orders.state.value.orEmpty().sortedBy { orderRank(it.status) }

    val filtering: Boolean get() = search.isNotBlank() || status != null

    /** As long as the list is in front. */
    suspend fun follow() {
        orders.lookAgain()
        snapshotFlow { orders.state }.collectLatest { state ->
            // An order that waits for its payment is cancelled when the time is up.
            while (state.value.orEmpty().any { it.paymentDue != null }) {
                delay(UNPAID_MS)
                orders.lookAgain()
            }
        }
    }

    fun type(words: String) {
        search = words.take(MOST_LETTERS)
        typing?.cancel()
        typing = viewModelScope.launch {
            delay(TYPING_MS)
            orders.change()
        }
    }

    fun choose(status: String?) {
        if (status == this.status) return
        this.status = status
        orders.change()
    }
}
