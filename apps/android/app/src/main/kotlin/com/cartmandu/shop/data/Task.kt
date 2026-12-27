package com.cartmandu.shop.data

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import java.io.IOException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

/** Something that a button starts: whether it is still running, and why it went wrong. A second tap
 *  while it runs does nothing. */
class Task(private val scope: CoroutineScope) {
    var running by mutableStateOf(false)
        private set
    var error by mutableStateOf<IOException?>(null)
        private set

    fun start(what: suspend () -> Unit) {
        if (running) return
        running = true
        error = null
        scope.launch {
            try {
                what()
            } catch (e: IOException) {
                error = e
            } finally {
                running = false
            }
        }
    }

    /** For something that must not get lost: it waits until this is free. */
    suspend fun free() = snapshotFlow { running }.first { !it }

    fun forgetError() {
        error = null
    }
}
