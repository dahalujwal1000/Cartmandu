package com.cartmandu.shop.ui.parts

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.ripple
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.rules.formatNumber
import com.cartmandu.shop.ui.LocalGo
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

private const val MOST_SHOWN = 99

/** The way to the cart from a page without tabs. */
@Composable
fun CartButton() {
    val go = LocalGo.current
    Box(
        Modifier.size(48.dp).clickable(
            interactionSource = null,
            indication = ripple(bounded = false, radius = 24.dp),
            role = Role.Button,
        ) { go(Route.CartNow) },
        Alignment.Center,
    ) {
        Icon(Icons.cart, LocalTexts.current("shopUI.cart"), Modifier.size(24.dp), tint = Colours.white)
        Count(LocalShop.current.cart.count, "cart.itemCount", Modifier.align(Alignment.TopEnd).offset(y = 3.dp))
    }
}

/** How many there are, on the icon. [words] say it to a screen reader. */
@Composable
fun Count(count: Int, words: String, modifier: Modifier) {
    if (count <= 0) return
    val t = LocalTexts.current
    val spoken = t(words, "count" to count)
    val shown = formatNumber(count.coerceAtMost(MOST_SHOWN).toLong(), t.language)
    Text(
        shown,
        style = Shop.type.smallBold,
        color = Colours.navyShell,
        textAlign = TextAlign.Center,
        modifier = modifier.defaultMinSize(minWidth = 20.dp).background(Colours.gold, Corners.pill)
            .padding(horizontal = 5.dp).semantics { contentDescription = spoken },
    )
}
