package com.cartmandu.shop.ui.parts

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.data.Net
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop
import kotlinx.coroutines.delay

/** From Wi-Fi to the mobile network takes a moment, and is not worth a word. */
private const val PATIENCE_MS = 1_500L
private const val AGAIN_MS = 15_000L

/** Whether to say it. */
@Composable
fun isOffline(net: Net): Boolean {
    var said by remember { mutableStateOf(net.offline) }
    LaunchedEffect(net.offline) {
        if (net.offline) delay(PATIENCE_MS)
        said = net.offline
    }
    return said
}

/** The whole app, and over it the words that the shop can't be reached. */
@Composable
fun UnderStrip(offline: Boolean, screens: @Composable BoxScope.() -> Unit) {
    // The strip lies under the clock then, and the screens begin below it.
    val top = if (offline) WindowInsets.statusBars else WindowInsets(0)
    Column(Modifier.fillMaxSize().background(Colours.cream)) {
        if (offline) OfflineStrip()
        Box(Modifier.weight(1f).consumeWindowInsets(top), content = screens)
    }
}

/** It asks again by itself. */
@Composable
private fun OfflineStrip() {
    val shop = LocalShop.current
    WhileShown(shop) {
        while (true) {
            delay(AGAIN_MS)
            shop.knock()
        }
    }
    Column(Modifier.fillMaxWidth().background(Colours.navyShell).statusBarsPadding()) {
        Text(
            LocalTexts.current(if (shop.net.shopAway) "app.shopAway" else "app.offline"),
            style = Shop.type.lead,
            color = Colours.goldInk,
            modifier = Modifier.fillMaxWidth().background(Colours.goldWash).padding(horizontal = SIDE, vertical = 8.dp)
                .semantics { liveRegion = LiveRegionMode.Polite },
        )
    }
}

/** Loads something [again] when the connection is back, also when that happened while another screen
 *  was in front. */
@Composable
fun WhenBackOnline(again: () -> Unit) {
    val net = LocalShop.current.net
    var seen by rememberSaveable { mutableIntStateOf(net.returns) }
    LaunchedEffect(net.returns) {
        if (seen == net.returns) return@LaunchedEffect
        seen = net.returns
        again()
    }
}
