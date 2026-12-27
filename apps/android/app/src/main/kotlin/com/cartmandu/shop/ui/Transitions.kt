package com.cartmandu.shop.ui

import androidx.compose.animation.AnimatedContentTransitionScope
import androidx.compose.animation.AnimatedContentTransitionScope.SlideDirection
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.navigation.NavBackStackEntry

private typealias Change = AnimatedContentTransitionScope<NavBackStackEntry>

private const val SLIDE_MS = 320
private const val TAB_FADE_MS = 140

/** The covered screen moves along a little: one part of this many. */
private const val COVERED_SHARE = 4
private val EASE = CubicBezierEasing(0.2f, 0f, 0f, 1f)

fun <T> slide() = tween<T>(SLIDE_MS, easing = EASE)

/** A new screen slides over the old one, and away again with Back. Tabs only change places. */
fun Change.comeOver() =
    if (betweenTabs()) fadeIn(tween(TAB_FADE_MS)) else slideIntoContainer(SlideDirection.Start, slide())

fun Change.goUnder() =
    if (betweenTabs()) {
        fadeOut(tween(TAB_FADE_MS))
    } else {
        slideOutOfContainer(SlideDirection.Start, slide()) { it / COVERED_SHARE }
    }

fun Change.comeBack() =
    if (betweenTabs()) {
        fadeIn(tween(TAB_FADE_MS))
    } else {
        slideIntoContainer(SlideDirection.End, slide()) { it / COVERED_SHARE }
    }

fun Change.leave() =
    if (betweenTabs()) fadeOut(tween(TAB_FADE_MS)) else slideOutOfContainer(SlideDirection.End, slide())

private fun Change.betweenTabs() = tabOf(initialState) != null && tabOf(targetState) != null
