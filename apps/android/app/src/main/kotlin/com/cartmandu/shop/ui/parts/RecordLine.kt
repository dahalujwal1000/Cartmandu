package com.cartmandu.shop.ui.parts

import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.cartmandu.shop.rules.digits
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

/** Below this a buyer should look twice before choosing the lowest price. */
private const val WEAK_PERCENT = 80

/** "93% of 48 orders went well". Rounded down: 100% means every order (ADR 0043). */
@Composable
fun RecordLine(good: Int, orders: Int, modifier: Modifier = Modifier, large: Boolean = false) {
    if (orders <= 0) return
    val t = LocalTexts.current
    val percent = good * 100 / orders
    val weak = percent < WEAK_PERCENT
    Text(
        t(
            if (weak) "shops.record.weak" else "shops.record.line",
            "share" to digits("$percent%", t.language),
            "count" to orders,
        ),
        modifier,
        style = when {
            large -> Shop.type.label
            weak -> Shop.type.smallBold
            else -> Shop.type.small
        },
        color = when {
            weak -> Colours.goldInk
            large -> Colours.ink
            else -> Colours.inkSoft
        },
    )
}
