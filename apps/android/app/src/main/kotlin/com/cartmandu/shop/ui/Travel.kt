package com.cartmandu.shop.ui

import androidx.compose.animation.AnimatedVisibilityScope
import androidx.compose.animation.EnterExitState
import androidx.compose.animation.SharedTransitionLayout
import androidx.compose.animation.SharedTransitionScope
import androidx.compose.animation.core.tween
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Shape

const val TRAVEL_MS = 300

/** All pages: photos can travel from one to the next. */
class PagesScope(val layout: SharedTransitionScope) {
    /** The page is being swiped away. It shrinks under the finger as a whole, so its photo stays in it. */
    var swiped by mutableStateOf(false)
}

private val LocalPages = staticCompositionLocalOf<PagesScope?> { null }

/** The page that something is on. */
private val LocalPage = compositionLocalOf<AnimatedVisibilityScope?> { null }

@Composable
fun Pages(content: @Composable (PagesScope) -> Unit) = SharedTransitionLayout {
    val pages = remember { PagesScope(this) }
    CompositionLocalProvider(LocalPages provides pages) { content(pages) }
}

@Composable
fun AnimatedVisibilityScope.Page(content: @Composable () -> Unit) {
    val pages = LocalPages.current
    LaunchedEffect(pages, transition) {
        snapshotFlow { transition.currentState == transition.targetState }.collect { still ->
            if (still) pages?.swiped = false
        }
    }
    CompositionLocalProvider(LocalPage provides this, content = content)
}

/** Whether the page has come to its place. What takes long to build waits for that: in the middle of
 *  the way it would stop the movement. A page that comes back is there at once. */
@Composable
fun hasArrived(): Boolean {
    var arrived by rememberSaveable { mutableStateOf(false) }
    val moving = LocalPage.current?.transition?.currentState == EnterExitState.PreEnter
    if (!moving && !arrived) arrived = true
    return arrived
}

/** A photo with the same [ticket] on the next page is this one: it travels there, and back again.
 *  Without a ticket it stays with its page. */
@Composable
fun Modifier.travels(ticket: String?, shape: Shape): Modifier {
    val pages = LocalPages.current
    val page = LocalPage.current
    if (ticket == null || pages == null || page == null || pages.swiped) return this
    return with(pages.layout) {
        this@travels.sharedElement(
            rememberSharedContentState(ticket),
            page,
            boundsTransform = { _, _ -> tween(TRAVEL_MS, easing = EASE) },
            clipInOverlayDuringTransition = OverlayClip(shape),
        )
    }
}
