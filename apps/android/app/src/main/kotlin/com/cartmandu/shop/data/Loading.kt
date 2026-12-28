package com.cartmandu.shop.data

import android.util.Log
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import java.io.IOException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

/** What a screen knows about something from the server. */
sealed interface Load<out T> {
    data object Waiting : Load<Nothing>

    data class Ready<T>(val value: T) : Load<T>

    data class Failed(val error: IOException) : Load<Nothing>
}

val <T> Load<T>.value: T? get() = (this as? Load.Ready)?.value

/** Asks the server for one thing and holds the answer for the screen. */
class Loader<T>(private val scope: CoroutineScope, private val ask: suspend () -> T) {
    var state: Load<T> by mutableStateOf(Load.Waiting)
        private set

    /** Pulled down: the old answer stays on the screen until the new one is here. */
    var refreshing by mutableStateOf(false)
        private set

    private var job: Job? = null

    val value: T? get() = state.value

    fun load(): Loader<T> {
        if (state is Load.Failed) state = Load.Waiting
        start()
        return this
    }

    fun refresh() {
        refreshing = true
        start()
    }

    /** Without a sign of it: the screen is in front again, or something may have happened. One that
     *  is on its way already will do. */
    fun lookAgain() {
        if (job?.isActive != true) load()
    }

    /** An answer that came with something else, such as a list after a change to it. */
    fun put(value: T) {
        job?.cancel()
        refreshing = false
        state = Load.Ready(value)
    }

    private fun start() {
        job?.cancel()
        job = scope.launch {
            try {
                state = Load.Ready(ask())
            } catch (e: IOException) {
                if (state !is Load.Ready) state = Load.Failed(e)
            }
            refreshing = false
        }
    }
}

/** One page of a long list, and where the next one starts. */
data class Page<T>(val items: List<T>, val next: String?)

/** A list that grows as the buyer scrolls. [id] tells two items apart: while the shop changes, the
 *  same product can come on two pages, and a list must not show it twice. */
class Pager<T>(
    private val scope: CoroutineScope,
    private val id: (T) -> Any,
    private val ask: suspend (cursor: String?) -> Page<T>,
) {
    /** The first page decides what the screen shows: boxes, an error or products. */
    var state: Load<List<T>> by mutableStateOf(Load.Waiting)
        private set
    var refreshing by mutableStateOf(false)
        private set
    var moreFailed by mutableStateOf(false)
        private set
    var hasMore by mutableStateOf(false)
        private set

    /** Something else was asked for since, such as another order: what is shown answers the old question. */
    var outdated by mutableStateOf(false)
        private set

    private var next: String? = null
    private var job: Job? = null

    /** Starts from the top. [keep]: the old list stays until the new one is here. */
    fun load(keep: Boolean = false): Pager<T> {
        if (keep) refreshing = true else state = Load.Waiting
        start()
        return this
    }

    /** Asks something else. The old list stays only until it is known what comes in its place. */
    fun change() {
        if (state.value.isNullOrEmpty()) {
            load()
            return
        }
        outdated = true
        start()
    }

    private fun start() {
        job?.cancel()
        job = scope.launch {
            try {
                val page = ask(null)
                state = Load.Ready(page.items.distinctBy(id))
                goOn(page)
            } catch (e: IOException) {
                if (outdated || state !is Load.Ready) state = Load.Failed(e)
            }
            outdated = false
            refreshing = false
        }
    }

    /** The top of the list again, without a sign of it. What came after the first page stays, so that
     *  the buyer keeps their place. */
    fun lookAgain() {
        if (job?.isActive == true) return
        val before = state.value
        if (before == null) {
            load()
            return
        }
        job = scope.launch {
            try {
                val page = ask(null)
                val longer = page.next != null && before.size > page.items.size
                state = Load.Ready((if (longer) page.items + before else page.items).distinctBy(id))
                if (!longer) goOn(page)
            } catch (e: IOException) {
                Log.i("Pager", "The old list stays: ${e.message}")
            }
        }
    }

    /** The end of the list is near. */
    fun more() {
        val cursor = next ?: return
        val before = state.value ?: return
        if (job?.isActive == true) return
        moreFailed = false
        job = scope.launch {
            try {
                val page = ask(cursor)
                state = Load.Ready((before + page.items).distinctBy(id))
                goOn(page)
            } catch (_: IOException) {
                moreFailed = true // the screen says so and offers to try again
            }
        }
    }

    private fun goOn(page: Page<T>) {
        next = page.next
        hasMore = page.next != null
        moreFailed = false
    }
}
