package com.cartmandu.shop.data

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue

/** Something small that the shop always has: whoever asks for it hears whether the shop is there. */
const val DOOR = "/site/policies"

/** Whether the shop can be reached. The phone says when it has no network at all, and every answer or
 *  failure of the [Api] says the rest. [onBack] runs when it can be reached again, and [onDoubt] when
 *  one page is broken, or the whole shop: then somebody has to knock at the [DOOR]. */
class Net(context: Context, private val onBack: () -> Unit, private val onDoubt: () -> Unit) {
    private val phone = context.getSystemService(ConnectivityManager::class.java)

    var offline by mutableStateOf(phone.activeNetwork == null)
        private set

    /** The internet is there, and the shop is not. */
    var shopAway by mutableStateOf(false)
        private set

    /** Counts how often the connection came back, for screens that show something old. */
    var returns by mutableIntStateOf(0)
        private set

    init {
        phone.registerDefaultNetworkCallback(
            object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) = back()

                override fun onLost(network: Network) = lost()
            },
        )
    }

    /** Any thread. */
    @Synchronized
    fun lost(shopAway: Boolean = false) {
        offline = true
        this.shopAway = shopAway
    }

    /** Any thread. */
    fun doubt() = onDoubt()

    /** Any thread. */
    fun back() {
        synchronized(this) {
            if (!offline) return
            offline = false
            shopAway = false
            returns++
        }
        onBack()
    }
}
