package com.cartmandu.shop.ui.parts

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle

/** Runs [what] while this screen is in front of the buyer. It stops when another screen or app comes
 *  over it, and starts again when they come back. */
@Composable
fun WhileShown(key: Any, what: suspend () -> Unit) {
    val here = LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(here, key) { here.repeatOnLifecycle(Lifecycle.State.STARTED) { what() } }
}
