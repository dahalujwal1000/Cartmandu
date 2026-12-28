package com.cartmandu.shop.ui

import androidx.compose.animation.AnimatedContentTransitionScope
import androidx.compose.animation.AnimatedContentTransitionScope.SlideDirection
import androidx.compose.animation.ContentTransform
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleOut
import androidx.compose.animation.togetherWith
import androidx.compose.ui.unit.IntOffset
import androidx.navigation.NavBackStackEntry
import androidx.navigation.NavDestination.Companion.hasRoute
import androidx.navigation.toRoute

private typealias Change = AnimatedContentTransitionScope<NavBackStackEntry>

const val SLIDE_MS = 280
private const val FADE_MS = 140
private const val STEP_MS = 250
private const val SWIPED_SIZE = 0.7f

/** The covered screen moves along a little: one part of this many. */
private const val COVERED_SHARE = 4
val EASE = CubicBezierEasing(0.2f, 0f, 0f, 1f)

fun <T> slide() = tween<T>(SLIDE_MS, easing = EASE)

/** A new screen slides over the old one, and away again with Back. Tabs only change places. */
fun Change.comeOver() = when {
    betweenTabs() -> fadeIn(tween(FADE_MS))
    else -> fadeOf(targetState)?.let { fadeIn(tween(it)) } ?: slideIntoContainer(SlideDirection.Start, slide())
}

fun Change.goUnder() = when {
    betweenTabs() -> fadeOut(tween(FADE_MS))
    else -> fadeOf(targetState)?.let(::stay) ?: slideOutOfContainer(SlideDirection.Start, slide()) { it / COVERED_SHARE }
}

fun Change.comeBack() = when {
    betweenTabs() -> fadeIn(tween(FADE_MS))
    fadeOf(initialState) != null -> EnterTransition.None
    else -> slideIntoContainer(SlideDirection.End, slide()) { it / COVERED_SHARE }
}

fun Change.leave() = when {
    betweenTabs() -> fadeOut(tween(FADE_MS))
    else -> fadeOf(initialState)?.let { fadeOut(tween(it)) } ?: slideOutOfContainer(SlideDirection.End, slide())
}

/** Swiped away, a page gets smaller under the finger, as everywhere on the phone, and then goes. */
fun shrink() = scaleOut(targetScale = SWIPED_SIZE) + fadeOut(tween(SLIDE_MS, easing = { way -> (way * 4 - 3).coerceAtLeast(0f) }))

/** From one step to the next on the same page, side by side, and the other way with Back. */
fun AnimatedContentTransitionScope<*>.step(forward: Boolean): ContentTransform {
    val way = if (forward) SlideDirection.Start else SlideDirection.End
    val time = tween<IntOffset>(STEP_MS, easing = EASE)
    return slideIntoContainer(way, time) togetherWith slideOutOfContainer(way, time) using null
}

/** The search has its field where every page has it, and a photo that travels leads the eye: such a
 *  page fades in over the one before, and out again. Null for one that slides. */
private fun fadeOf(page: NavBackStackEntry): Int? = when {
    page.destination.hasRoute<Route.Search>() -> FADE_MS
    page.destination.hasRoute<Route.Product>() && page.toRoute<Route.Product>().ticket != null -> TRAVEL_MS
    else -> null
}

/** In its place until the other one covers it. */
private fun stay(ms: Int) = fadeOut(tween(ms, easing = { 0f }))

private fun Change.betweenTabs() = tabOf(initialState) != null && tabOf(targetState) != null
