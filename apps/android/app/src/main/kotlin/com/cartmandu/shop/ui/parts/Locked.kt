package com.cartmandu.shop.ui.parts

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.LifecycleStartEffect
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.withResumed
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.data.Lock
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts

/** Asks for the fingerprint, face or PIN of this phone, and goes on only if it was right. */
typealias Ask = (words: String, onRight: () -> Unit) -> Unit

val LocalAsk = staticCompositionLocalOf<Ask> { error("Nobody to ask") }

/** Tells the lock when the app is left, and when somebody is back. */
@Composable
fun WatchLock(lock: Lock) {
    LifecycleStartEffect(lock) {
        lock.back()
        onStopOrDispose { lock.left() }
    }
}

/** What only the owner of the phone may see, when they wish so. The [screen] comes back as it was
 *  left, also a form that is half filled in. */
@Composable
fun Locked(onBack: (() -> Unit)? = null, screen: @Composable () -> Unit) {
    val shop = LocalShop.current
    val keeper = rememberSaveableStateHolder()
    if (shop.session.user != null && shop.lock.closed) {
        LockPage(onBack)
    } else {
        keeper.SaveableStateProvider("screen", screen)
    }
}

@Composable
private fun LockPage(onBack: (() -> Unit)?) {
    val t = LocalTexts.current
    val ask = LocalAsk.current
    val shop = LocalShop.current
    val notices = LocalNotices.current
    val here = LocalLifecycleOwner.current.lifecycle
    val unlock = { ask(t("app.lock.ask"), shop.lock::open) }
    // Once by itself. Whoever says no there finds the button.
    LaunchedEffect(here) { here.withResumed { unlock() } }
    Column(Modifier.fillMaxSize()) {
        TitleBar(t("app.lock.title"), onBack)
        EmptyState(Icons.lock, t("app.lock.hint")) {
            Column(Modifier.fillMaxWidth(), Arrangement.spacedBy(8.dp)) {
                MainButton(t("app.lock.open"), unlock, Modifier.fillMaxWidth())
                QuietButton(
                    t("auth.logout"),
                    { shop.session.leave(); notices.say(t("app.signedOut")) },
                    Modifier.fillMaxWidth(),
                )
            }
        }
    }
}
