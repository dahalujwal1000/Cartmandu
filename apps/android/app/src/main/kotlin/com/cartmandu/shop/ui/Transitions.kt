package com.cartmandu.shop.ui

import androidx.compose.animation.AnimatedContentTransitionScope
import androidx.compose.animation.ContentTransform
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.navigation.NavBackStackEntry
import androidx.navigation.NavDestination.Companion.hasRoute

private typealias Change = AnimatedContentTransitionScope<NavBackStackEntry>

private const val FADE_MS = 140
private const val SHRINK_MS = 280
private const val SWIPED_SIZE = 0.7f
val EASE = CubicBezierEasing(0.2f, 0f, 0f, 1f)

/** From one step to the next the old words go first, too. */
private const val WORDS_GO_MS = 80
private const val WORDS_COME_MS = 170

private val Change.stays get() = ExitTransition.KeepUntilTransitionsFinished

// Most pages move by themselves, below their bars (Page.kt), and only have to stay until that is over.
// Tabs only change places, and the search has its field where every page has it: these fade as a whole.

fun Change.comeOver(pages: Pages): EnterTransition {
    val fades = toTab() || targetState.isSearch()
    pages.begin(whole = fades)
    return if (fades) fadeIn(tween(FADE_MS)) else EnterTransition.None
}

fun Change.goUnder(): ExitTransition = if (toTab()) fadeOut(tween(FADE_MS)) else stays

fun Change.comeBack(pages: Pages): EnterTransition {
    pages.begin(whole = betweenTabs() || initialState.isSearch())
    return if (betweenTabs()) fadeIn(tween(FADE_MS)) else EnterTransition.None
}

fun Change.leave(): ExitTransition =
    if (betweenTabs() || initialState.isSearch()) fadeOut(tween(FADE_MS)) else stays

/** The same under the finger. A page that grew out of something follows the finger there. */
fun Change.comeBackSwiped(pages: Pages): EnterTransition {
    pages.begin(whole = initialState.ticket == null, swiped = true)
    return EnterTransition.None
}

/** Any other page gets smaller as a whole, as everywhere on the phone, and then goes. */
fun Change.leaveSwiped(): ExitTransition {
    if (initialState.ticket != null) return stays
    return scaleOut(targetScale = SWIPED_SIZE) + fadeOut(tween(SHRINK_MS, easing = { way -> (way * 4 - 3).coerceAtLeast(0f) }))
}

/** From one step to the next on the same page, and the other way with Back. */
fun AnimatedContentTransitionScope<*>.step(forward: Boolean): ContentTransform {
    val side = if (forward) GLIDE_SHARE else -GLIDE_SHARE
    val come = slideInHorizontally(spring(stiffness = STIFFNESS)) { it / side } + fadeIn(tween(WORDS_COME_MS, delayMillis = WORDS_GO_MS))
    val go = slideOutHorizontally(spring(stiffness = STIFFNESS)) { -it / side } + fadeOut(tween(WORDS_GO_MS))
    return come togetherWith go using null
}

private fun NavBackStackEntry.isSearch() = destination.hasRoute<Route.Search>()

private fun Change.toTab() = tabOf(targetState) != null

private fun Change.betweenTabs() = tabOf(initialState) != null && tabOf(targetState) != null
