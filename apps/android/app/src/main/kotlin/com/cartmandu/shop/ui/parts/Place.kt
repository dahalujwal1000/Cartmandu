package com.cartmandu.shop.ui.parts

import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.grid.LazyGridState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable

/** The first row, and how far it is scrolled away. */
private val TOP = listOf(0, 0)

/** Where the buyer is in a [list]. [waiting]: where they were when Android closed the app in the background. */
private class Place<L>(val list: L, var waiting: List<Int>? = null)

/** For a list whose rows come later than its page. An app that Android has closed starts with grey boxes, too
 *  few for the old place; it would be lost. So it waits until the list is [ready], which means as long as
 *  it was. Whoever has scrolled by then stays where they are. */
@Composable
private fun <L> rememberPlace(ready: Boolean, at: (List<Int>) -> L, place: (L) -> List<Int>, go: L.(Int, Int) -> Unit): L {
    val saver = listSaver<Place<L>, Int>(
        save = { it.waiting ?: place(it.list) },
        restore = { if (ready) Place(at(it)) else Place(at(TOP), waiting = it) },
    )
    val here = rememberSaveable(saver = saver) { Place(at(TOP)) }
    SideEffect {
        val (row, offset) = here.waiting?.takeIf { ready } ?: return@SideEffect
        here.waiting = null
        if (place(here.list) == TOP) here.list.go(row, offset)
    }
    return here.list
}

@Composable
fun rememberGridPlace(ready: Boolean): LazyGridState = rememberPlace(
    ready,
    at = { (row, offset) -> LazyGridState(row, offset) },
    place = { listOf(it.firstVisibleItemIndex, it.firstVisibleItemScrollOffset) },
    go = LazyGridState::requestScrollToItem,
)

@Composable
fun rememberListPlace(ready: Boolean): LazyListState = rememberPlace(
    ready,
    at = { (row, offset) -> LazyListState(row, offset) },
    place = { listOf(it.firstVisibleItemIndex, it.firstVisibleItemScrollOffset) },
    go = LazyListState::requestScrollToItem,
)
