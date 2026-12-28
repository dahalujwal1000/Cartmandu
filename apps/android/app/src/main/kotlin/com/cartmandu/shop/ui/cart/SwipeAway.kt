package com.cartmandu.shop.ui.cart

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.SwipeToDismissBox
import androidx.compose.material3.Text
import androidx.compose.material3.rememberSwipeToDismissBoxState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.data.Task
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

/** This share of the way, or a quick flick. */
private const val FAR_ENOUGH = 0.4f

/** A line that the finger can pull away to the left. It comes back when [removing] did not work. The
 *  button that does the same stays, for everybody who can't or doesn't know. */
@Composable
fun SwipeAway(removing: Task, onAway: () -> Unit, content: @Composable () -> Unit) {
    val state = rememberSwipeToDismissBoxState(positionalThreshold = { it * FAR_ENOUGH })
    SwipeToDismissBox(
        state,
        backgroundContent = { Behind() },
        enableDismissFromStartToEnd = false,
        gesturesEnabled = !removing.running && !LocalShop.current.net.offline,
        onDismiss = { onAway() },
    ) {
        Box(Modifier.background(Colours.white)) { content() }
    }
    LaunchedEffect(removing.error) { if (removing.error != null) state.reset() }
}

@Composable
private fun Behind() {
    Box(
        Modifier.fillMaxSize().background(Colours.madderWash).padding(horizontal = 20.dp).clearAndSetSemantics {},
        Alignment.CenterEnd,
    ) { Text(LocalTexts.current("cart.remove"), style = Shop.type.label, color = Colours.madder) }
}
