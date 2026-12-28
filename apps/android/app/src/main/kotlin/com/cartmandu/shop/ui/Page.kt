package com.cartmandu.shop.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.navigation.NavBackStackEntry
import androidx.navigation.NavDeepLink
import androidx.navigation.NavGraphBuilder
import androidx.navigation.compose.composable
import com.cartmandu.shop.ui.theme.Colours

/** A screen on a ground of its own: while it slides over another one, that one must not shine through. */
inline fun <reified T : Any> NavGraphBuilder.page(
    deepLinks: List<NavDeepLink> = emptyList(),
    noinline content: @Composable (NavBackStackEntry) -> Unit,
) = composable<T>(deepLinks = deepLinks) {
    Page { Box(Modifier.fillMaxSize().background(Colours.cream)) { content(it) } }
}
