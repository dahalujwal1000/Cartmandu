package com.cartmandu.shop.ui.orders

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.cartmandu.shop.ShopContainer
import com.cartmandu.shop.data.DeliveryCode
import com.cartmandu.shop.data.DoorProblemReport
import com.cartmandu.shop.data.IssueReport
import com.cartmandu.shop.data.Loader
import com.cartmandu.shop.data.OrderDetail
import com.cartmandu.shop.data.Task
import com.cartmandu.shop.rules.OrderStatus
import com.cartmandu.shop.ui.parts.PhotoTray
import java.io.IOException
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.collectLatest

/** As many as the server takes with a return or a report. */
private const val MOST_PROOF = 3
private const val AT_THE_DOOR_MS = 5_000L
private const val SOON_MS = 15_000L
private const val ON_THE_WAY_MS = 30_000L

/** How long until the page asks again how the order stands; null while nothing is about to happen.
 *  Where no message is sent, the code comes only by this page. */
private fun lookAgainAfter(order: OrderDetail): Long? = when (order.status) {
    OrderStatus.AT_DOOR -> if (order.deliveryCodeOnPage) AT_THE_DOOR_MS else SOON_MS
    OrderStatus.SHIPPED -> ON_THE_WAY_MS.takeIf { order.deliveryCodeOnPage }
    OrderStatus.TO_PAY -> SOON_MS
    else -> null
}

class OrderModel(private val shop: ShopContainer, kept: SavedStateHandle, private val id: String) : ViewModel() {
    val order = Loader(viewModelScope) { shop.orders.order(id) }
    val buyAgain = BuyAgain(shop.cart, viewModelScope)

    /** As long as the page is in front. What it shows stays when an answer is missing. */
    suspend fun follow() {
        order.lookAgain()
        snapshotFlow { order.value?.let(::lookAgainAfter) }.collectLatest { wait ->
            while (wait != null) {
                delay(wait)
                order.lookAgain()
            }
        }
    }

    /** Only here, never on the phone's disk. */
    private var opened by mutableStateOf<DeliveryCode?>(null)

    /** Once the rider asks for a new code, the old digits are wrong and must not stay. */
    val code: String?
        get() = opened?.takeIf { it.expiresAt == order.value?.deliveryCodeExpiresAt }?.code

    val opening = Task(viewModelScope)
    val door = Task(viewModelScope)
    val cancelling = Task(viewModelScope)
    val reporting = Task(viewModelScope)
    val proof = PhotoTray(viewModelScope, kept, MOST_PROOF) { shop.photos.aboutOrder(id, it) }

    fun openCode() = opening.start {
        orElseLook {
            val got = shop.orders.code(id)
            opened = got
            order.value?.let { order.put(it.copy(deliveryCodeExpiresAt = got.expiresAt)) }
        }
    }

    fun somethingIsWrong(problem: String, note: String, onDone: () -> Unit) = door.start {
        orElseLook { order.put(shop.orders.somethingIsWrong(id, DoorProblemReport(problem, note.ifEmpty { null }))) }
        onDone()
    }

    fun fineAfterAll() = door.start { orElseLook { order.put(shop.orders.fineAfterAll(id)) } }

    fun cancel(reason: String, onDone: () -> Unit) = cancelling.start {
        orElseLook { order.put(shop.orders.cancel(id, reason.trim().ifEmpty { null })) }
        onDone()
    }

    /** [kind]: return or problem. The photos of the [proof] go along. */
    fun report(kind: String, reason: String, details: String, onDone: () -> Unit) = reporting.start {
        orElseLook { order.put(shop.orders.report(id, kind, IssueReport(reason, details, proof.ids))) }
        onDone()
    }

    /** A refusal often means that the order has moved on: the page shows how it stands now. */
    private suspend fun orElseLook(what: suspend () -> Unit) {
        try {
            what()
        } catch (e: IOException) {
            order.lookAgain()
            throw e
        }
    }
}
