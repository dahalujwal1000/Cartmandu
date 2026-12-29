package com.cartmandu.shop.data

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import java.io.IOException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.Serializable

/** [priceAtAddPaisa]: what it cost when it was saved. */
@Serializable
data class WishlistItem(val product: ProductSummary, val priceAtAddPaisa: Long? = null, val wantsStockAlert: Boolean)

/** The newest first. [limit]: as many as one buyer can save. */
@Serializable
data class Wishlist(val items: List<WishlistItem>, val limit: Int)

@Serializable
data class WishlistChange(val wantsStockAlert: Boolean)

/** What the buyer saved, the same on every screen. Only an account has such a list. A tap on a heart
 *  counts at once; the server hears of the taps one after the other, so that the last one stays, and
 *  when it refuses one, its list decides again. */
class WishKeeper(private val api: Api, private val scope: CoroutineScope) {
    var state: Load<Wishlist> by mutableStateOf(Load.Waiting)
        private set
    var refreshing by mutableStateOf(false)
        private set

    private class Tap(val saved: Boolean)

    /** Taps that the server has not answered yet, the last one of each product. */
    private val taps = mutableStateMapOf<String, Tap>()
    private val turn = Mutex()
    private var reading: Job? = null

    /** Counts the people, so that a late answer never brings back the last one's list. */
    private var person = 0

    fun isSaved(slug: String): Boolean =
        taps[slug]?.saved ?: state.value?.items.orEmpty().any { it.product.slug == slug }

    /** Somebody else is at the phone now, or nobody with an account. */
    fun startOver(signedIn: Boolean) {
        person++
        state = Load.Waiting
        reading?.cancel()
        if (signedIn) read() else taps.clear()
    }

    fun load() {
        if (state is Load.Failed) state = Load.Waiting
        read()
    }

    fun refresh() {
        refreshing = true
        read()
    }

    /** Without a sign of it: the list is in front again. */
    fun lookAgain() {
        if (reading?.isActive != true) load()
    }

    private fun read() {
        reading?.cancel()
        reading = scope.launch {
            try {
                val nothingYet = state is Load.Waiting
                change { if (nothingYet) oldThenNew(::ask) { state = Load.Ready(it) } else ask() }
            } catch (e: IOException) {
                if (state !is Load.Ready) state = Load.Failed(e)
            }
            refreshing = false
        }
    }

    private suspend fun ask(): Wishlist = api.get(Wishlist.serializer(), "/wishlist")

    fun save(slug: String, saved: Boolean, onRefused: (IOException) -> Unit) {
        val tap = Tap(saved)
        taps[slug] = tap
        scope.launch {
            try {
                change { api.change(Wishlist.serializer(), if (saved) "PUT" else "DELETE", "/wishlist/$slug") }
            } catch (e: IOException) {
                onRefused(e)
            } finally {
                if (taps[slug] === tap) taps.remove(slug)
            }
        }
    }

    suspend fun tellWhenBack(slug: String, wanted: Boolean) = change {
        api.send(Wishlist.serializer(), "PATCH", "/wishlist/$slug", WishlistChange(wanted))
    }

    private suspend fun change(ask: suspend () -> Wishlist) = turn.withLock {
        val asker = person
        val list = ask()
        if (asker == person) state = Load.Ready(list)
    }
}
