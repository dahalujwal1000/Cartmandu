package com.cartmandu.shop.ui.parts

import androidx.compose.material3.Snackbar
import androidx.compose.material3.SnackbarDuration
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SnackbarResult
import androidx.compose.runtime.Composable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

/** Short words at the bottom of the screen about what just happened. They stay when the screen
 *  changes, so that "Undo" can still be tapped. */
class Notices(private val scope: CoroutineScope) {
    val host = SnackbarHostState()

    /** The newest one takes the place of the one before. */
    fun say(words: String, action: String? = null, onAction: () -> Unit = {}) {
        scope.launch {
            host.currentSnackbarData?.dismiss()
            val duration = if (action == null) SnackbarDuration.Short else SnackbarDuration.Long
            if (host.showSnackbar(words, action, duration = duration) == SnackbarResult.ActionPerformed) onAction()
        }
    }
}

val LocalNotices = staticCompositionLocalOf<Notices> { error("No notices") }

@Composable
fun NoticePlace(notices: Notices, modifier: Modifier) {
    SnackbarHost(notices.host, modifier) { data ->
        Snackbar(
            data,
            shape = Corners.card,
            containerColor = Colours.navyShell,
            contentColor = Colours.white,
            actionColor = Colours.gold,
        )
    }
}
