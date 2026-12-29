package com.cartmandu.shop.data

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import java.io.IOException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/** Which updates also come by email or text. A switch counts at once; the server hears of the taps
 *  one after the other, also after the buyer has left the page. What it refuses goes back. */
class NewsSwitches(private val desk: AccountDesk, private val scope: CoroutineScope) {
    val answer = Loader(scope, keptFirst = false) { desk.newsSettings() }

    /** Taps that the server has not answered yet. */
    private val waiting = mutableStateListOf<NewsSettingsChange>()
    private val turn = Mutex()

    val now: NewsSettings? get() = answer.value?.let { waiting.fold(it, NewsSettings::with) }
    var error by mutableStateOf<IOException?>(null)
        private set

    fun set(kinds: List<String>, on: Boolean) = send(NewsSettingsChange(kinds.map { NewsSetting(it, on) }))

    fun setTexts(on: Boolean) = send(NewsSettingsChange(emptyList(), smsUpdates = on))

    private fun send(change: NewsSettingsChange) {
        waiting += change
        error = null
        scope.launch {
            try {
                turn.withLock { answer.put(desk.change(change)) }
            } catch (e: IOException) {
                error = e
            } finally {
                waiting -= change
            }
        }
    }
}

private fun NewsSettings.with(change: NewsSettingsChange): NewsSettings {
    val now = change.items.associate { it.kind to it.outsideApp }
    return copy(
        items = items.map { it.copy(outsideApp = now[it.kind] ?: it.outsideApp) },
        smsUpdates = change.smsUpdates ?: smsUpdates,
    )
}
