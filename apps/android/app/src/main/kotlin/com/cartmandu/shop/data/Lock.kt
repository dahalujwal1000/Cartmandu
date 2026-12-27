package com.cartmandu.shop.data

import android.os.SystemClock
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import java.util.concurrent.TimeUnit

private val OPEN_MS = TimeUnit.MINUTES.toMillis(1)

/** The buyer's wish that account and orders open only for the owner of the phone. It is a door in the
 *  app, not one more encryption: what lies behind it is protected like everything of the [Vault]. */
class Lock(
    private val prefs: Prefs,
    private val phoneHasLock: () -> Boolean,
    private val now: () -> Long = SystemClock::elapsedRealtime,
) {
    /** Without a screen lock on the phone there is nothing to ask for. */
    var on by mutableStateOf(prefs.lock && phoneHasLock())
        private set
    private var opened by mutableStateOf(false)
    private var leftAt: Long? = null

    val possible: Boolean get() = phoneHasLock()
    val closed: Boolean get() = on && !opened

    /** Only after asking. Who switches it on is there already. */
    fun set(on: Boolean) {
        prefs.lock = on
        this.on = on
        opened = on
    }

    fun open() {
        opened = true
    }

    /** Another app is in front. */
    fun left() {
        leftAt = now()
    }

    fun back() {
        on = prefs.lock && phoneHasLock()
        val since = leftAt ?: return
        leftAt = null
        if (now() - since > OPEN_MS) opened = false
    }
}
