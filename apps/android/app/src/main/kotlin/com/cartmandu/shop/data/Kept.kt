package com.cartmandu.shop.data

import java.io.IOException
import kotlin.coroutines.CoroutineContext
import kotlin.coroutines.EmptyCoroutineContext
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** Work with this mark sends nothing: the [Api] only looks for what the phone still has. */
private object OnlyKept : CoroutineContext.Element, CoroutineContext.Key<OnlyKept> {
    override val key get() = this
}

suspend fun onlyKept(): Boolean = currentCoroutineContext()[OnlyKept] != null

/** For work that goes on elsewhere, and has to ask the same one: the server or only the phone. */
suspend fun sameSource(): CoroutineContext = currentCoroutineContext()[OnlyKept] ?: EmptyCoroutineContext

class NotAsked : IOException("Only what the phone has was asked for")

/** Asks the server. Until it answers, [onOld] gets what the phone still has of the last answer. */
suspend fun <T> oldThenNew(ask: suspend () -> T, onOld: (T) -> Unit): T = coroutineScope {
    val old = launch {
        val kept = try {
            withContext(OnlyKept) { ask() }
        } catch (_: IOException) {
            return@launch // the phone has nothing
        }
        onOld(kept)
    }
    try {
        ask().also { old.cancel() }
    } catch (e: IOException) {
        // What is on the screen by then decides what the failure means.
        old.join()
        throw e
    }
}
