package com.cartmandu.shop.data

import android.util.Log
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.SavedStateHandle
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

/** Asks the server for one thing and holds the answer for the screen. Until it comes, the screen shows
 *  the one of the last time. Not with [keptFirst] off: a form must not change under the buyer's hands. */
class Loader<T>(private val scope: CoroutineScope, private val keptFirst: Boolean = true, private val ask: suspend () -> T) {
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
                val nothingYet = keptFirst && state is Load.Waiting
                state = Load.Ready(if (nothingYet) oldThenNew(ask) { state = Load.Ready(it) } else ask())
            } catch (e: IOException) {
                if (e.final || state !is Load.Ready) state = Load.Failed(e) else oldOneStays(e)
            }
            refreshing = false
        }
    }
}

/** The strip at the top says it when the whole shop can't be reached. */
private fun oldOneStays(e: IOException) {
    Log.i("Loading", "What was there before stays: ${e.message}")
}

/** One page of a long list, and where the next one starts. */
data class Page<T>(val items: List<T>, val next: String?)

/** A list that grows as the buyer scrolls, and starts with the one of the last time. [id] tells two items
 *  apart: while the shop changes, the same product can come on two pages, and a list must not show it twice.
 *  [kept] remembers under its [name] how long it got. When Android has closed the app in the background, the
 *  list comes back with all its pages, so that the buyer finds their place in it. */
class Pager<T>(
    private val scope: CoroutineScope,
    private val kept: SavedStateHandle,
    name: String,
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

    /** Something else was asked for since, such as another order: what is shown answers the old question. */
    var outdated by mutableStateOf(false)
        private set

    /** The list is as long as it was, or as long as it gets by itself: a place in it can be found again. */
    var whole by mutableStateOf(false)
        private set

    /** Goes up with every page that comes, and with every one that was given up: the end of the list then
     *  asks once more, if it is in sight. */
    var turns by mutableIntStateOf(0)
        private set

    private var next: String? by mutableStateOf(null)
    val hasMore: Boolean get() = next != null

    /** In [kept]. What a page was opened with is in there too, under names without spaces. */
    private val lengthKey = "length of $name"

    /** On its way: the start of the list, and what comes after it. */
    private var job: Job? = null
    private var growth: Job? = null

    /** Starts from the top. [keep]: the old list stays until the new one is here. */
    fun load(keep: Boolean = false): Pager<T> {
        if (keep) refreshing = true else state = Load.Waiting
        start()
        return this
    }

    /** Asks something else. The old list stays only until it is known what comes in its place. */
    fun change() {
        kept[lengthKey] = 0
        if (state.value.isNullOrEmpty()) {
            load()
            return
        }
        outdated = true
        start()
    }

    private fun start() {
        job?.cancel()
        growth?.cancel()
        val nothingYet = outdated || state is Load.Waiting
        val before = kept.get<Int>(lengthKey) ?: 0
        job = scope.launch {
            try {
                show(if (nothingYet) oldThenNew({ upTo(before) }) { show(it, before) } else ask(null))
            } catch (e: IOException) {
                if (e.final || outdated || state !is Load.Ready) state = Load.Failed(e) else oldOneStays(e)
                turns++
            }
            whole = state is Load.Ready
            outdated = false
            refreshing = false
        }
    }

    /** All the pages that the list had. */
    private suspend fun upTo(length: Int): Page<T> {
        var list = ask(null)
        while (list.items.size < length) {
            val more = try {
                ask(list.next ?: break)
            } catch (e: IOException) {
                // The old list is longer, and stays. Without one the buyer gets what there is.
                if (state is Load.Ready && !outdated) throw e else break
            }
            list = Page((list.items + more.items).distinctBy(id), more.next)
        }
        return list
    }

    private fun show(list: Page<T>, length: Int = 0) {
        put(list.items, list.next)
        whole = list.items.size >= length
        outdated = false
    }

    private fun put(items: List<T>, next: String?) {
        val list = items.distinctBy(id)
        state = Load.Ready(list)
        kept[lengthKey] = list.size
        this.next = next
        moreFailed = false
        turns++
    }

    /** The top of the list again, without a sign of it. What came after the first page stays, so that
     *  the buyer keeps their place. */
    fun lookAgain() {
        if (job?.isActive == true || growth?.isActive == true) return
        val before = state.value
        if (before == null) {
            load()
            return
        }
        job = scope.launch {
            try {
                val page = ask(null)
                val longer = page.next != null && before.size > page.items.size
                if (longer) put(page.items + before, next) else put(page.items, page.next)
            } catch (e: IOException) {
                oldOneStays(e)
            }
        }
    }

    /** The end of the list is near. */
    fun more() {
        if (growth?.isActive == true || state.value == null) return
        growth = scope.launch {
            job?.join() // it can change what comes next
            val cursor = next ?: return@launch
            val before = state.value ?: return@launch
            moreFailed = false
            try {
                val page = ask(cursor)
                put(before + page.items, page.next)
            } catch (_: IOException) {
                moreFailed = true // the screen says so and offers to try again
            }
        }
    }
}
