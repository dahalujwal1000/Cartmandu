package com.cartmandu.shop.ui.parts

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.MutableTransitionState
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue

const val GAP_MS = 220
private val OPENS = expandVertically(tween(GAP_MS)) + fadeIn(tween(GAP_MS))
private val CLOSES = shrinkVertically(tween(GAP_MS)) + fadeOut(tween(GAP_MS))

/** Something that is there or not: the page closes the gap instead of jumping. */
@Composable
fun Gap(there: Boolean, content: @Composable () -> Unit) =
    AnimatedVisibility(there, enter = OPENS, exit = CLOSES) { content() }

/** A list in which nothing jumps. What is gone from it stays in [all], in its old place, until its
 *  gap is closed. */
@Stable
class Shown<T : Any>(first: List<T>, private val key: (T) -> Any) {
    private var now = first
    private var there by mutableStateOf<Set<Any>>(first.mapTo(HashSet(), key))

    /** Those that don't open a gap any more, because they have been here before. */
    private val met = there.toMutableSet()

    var all by mutableStateOf(first)
        private set

    /** How many there are, without those that are leaving. */
    val size: Int get() = there.size

    fun take(items: List<T>) {
        if (items === now) return
        now = items
        val keys = items.mapTo(HashSet(), key)
        val next = items.toMutableList()
        all.forEachIndexed { i, old ->
            if (key(old) in keys) return@forEachIndexed
            // Behind the one that stood before it.
            next.add(if (i == 0) 0 else next.indexOfFirst { key(it) == key(all[i - 1]) } + 1, old)
        }
        all = next
        there = keys
    }

    @Composable
    fun Line(item: T, content: @Composable () -> Unit) {
        val id = key(item)
        val state = remember { MutableTransitionState(id in met) }
        state.targetState = id in there
        SideEffect { met += id }
        AnimatedVisibility(state, enter = OPENS, exit = CLOSES) { content() }
        if (state.isIdle && !state.currentState) {
            LaunchedEffect(id) {
                met -= id
                all = all.filter { key(it) != id }
            }
        }
    }
}

@Composable
fun <T : Any> rememberShown(items: List<T>, key: (T) -> Any): Shown<T> =
    remember { Shown(items, key) }.also { it.take(items) }
