package com.cartmandu.shop.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.rules.formatNumber
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

val TAB_BAR_HEIGHT = 62.dp

enum class Tab(val route: Route, val words: String, val icon: () -> ImageVector) {
    HOME(Route.Home, "shopUI.home", { Icons.home }),
    CATEGORIES(Route.Categories, "nav.categories", { Icons.layers }),
    CART(Route.Cart, "shopUI.cart", { Icons.cart }),
    ORDERS(Route.Orders, "nav.orders", { Icons.box }),
    ACCOUNT(Route.Account, "auth.menu.label", { Icons.person }),
}

/** The five parts of the app, one short word each. */
@Composable
fun TabBar(current: Tab, inCart: Int, news: Int, onChoose: (Tab) -> Unit) {
    Column(Modifier.background(Colours.white).navigationBarsPadding()) {
        HorizontalDivider(color = Colours.rule)
        BoxWithConstraints {
            val size = wordSize(maxWidth / Tab.entries.size)
            Tabs(current, inCart, news, size, onChoose)
        }
    }
}

/** One size for all five words: the longest must fit under its icon, also when the phone has large text. */
@Composable
private fun wordSize(room: Dp): TextUnit {
    val t = LocalTexts.current
    val measure = rememberTextMeasurer()
    val style = Shop.type.smallBold
    val longest = Tab.entries.maxOf { measure.measure(t(it.words), style, softWrap = false).size.width }
    val most = with(LocalDensity.current) { (room - WORD_MARGIN).toPx() }
    return style.fontSize * (most / longest).coerceAtMost(1f)
}

private val WORD_MARGIN = 6.dp

@Composable
private fun Tabs(current: Tab, inCart: Int, news: Int, wordSize: TextUnit, onChoose: (Tab) -> Unit) {
    Row(Modifier.fillMaxWidth().height(TAB_BAR_HEIGHT).selectableGroup()) {
        for (tab in Tab.entries) {
            val on = tab == current
            Column(
                Modifier.weight(1f).fillMaxHeight().selectable(on, role = Role.Tab) { onChoose(tab) },
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center,
            ) {
                val ground = if (on) Colours.navyWash else Color.Transparent
                Box(Modifier.size(width = 52.dp, height = 30.dp).background(ground, Corners.pill), Alignment.Center) {
                    Icon(
                        tab.icon(),
                        contentDescription = null,
                        tint = if (on) Colours.navyAction else Colours.inkSoft,
                        modifier = Modifier.size(23.dp),
                    )
                    val corner = Modifier.align(Alignment.TopEnd)
                    if (tab == Tab.CART) Count(inCart, "cart.itemCount", corner)
                    if (tab == Tab.ACCOUNT) Count(news, "notifications.bell", corner)
                }
                Text(
                    LocalTexts.current(tab.words),
                    style = if (on) Shop.type.smallBold else Shop.type.small,
                    fontSize = wordSize,
                    color = if (on) Colours.navyDeep else Colours.inkSoft,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

private const val MOST_SHOWN = 99

/** How many there are, on the icon. [words] say it to a screen reader. */
@Composable
private fun Count(count: Int, words: String, modifier: Modifier) {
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
