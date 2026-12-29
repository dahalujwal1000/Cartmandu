package com.cartmandu.shop.ui.parts

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.clearAndSetSemantics

private const val FADE_MS = 150

/** Nothing is quite gone at first, only pale: an empty screen for a moment would flicker. */
private const val PALE = 0.3f

/** For what was waited for behind grey boxes: it fades in when it comes. What is there from the
 *  start is simply there. */
@Composable
fun rememberArrival(waiting: Boolean): State<Float> = fadeWhen(waiting) { waited -> if (waited && !waiting) PALE else 1f }

fun Modifier.arriving(clear: State<Float>): Modifier = graphicsLayer { alpha = clear.value }

/** What stands here is no longer true, and the new words are not here yet: pale, and not read aloud. */
fun Modifier.outOfDate(yes: Boolean): Modifier = if (yes) alpha(PALE).clearAndSetSemantics {} else this

/** An amount that just changed. */
@Composable
fun Modifier.changed(value: Any): Modifier = arriving(fadeWhen(value) { before -> if (before == value) 1f else PALE })

private class Last<T>(var value: T)

/** Starts [from] there each time the [value] is another one. */
@Composable
private fun <T> fadeWhen(value: T, from: (before: T) -> Float): State<Float> {
    val last = remember { Last(value) }
    val clear = remember(value) { Animatable(from(last.value)).also { last.value = value } }
    LaunchedEffect(clear) { clear.animateTo(1f, tween(FADE_MS)) }
    return clear.asState()
}
