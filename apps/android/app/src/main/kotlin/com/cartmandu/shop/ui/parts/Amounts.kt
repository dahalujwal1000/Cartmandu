package com.cartmandu.shop.ui.parts

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.rules.formatNpr
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

/** A name and an amount at the ends of a line. The last line of a sum is [strong]. An amount that is [late] is
 *  no longer true, and the new one is on its way. */
@Composable
fun AmountRow(
    words: String,
    paisa: Long,
    strong: Boolean = false,
    colour: Color = Colours.ink,
    off: Boolean = false,
    late: Boolean = false,
) {
    val t = LocalTexts.current
    Row(
        Modifier.fillMaxWidth().semantics(mergeDescendants = true) {},
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            words,
            style = if (strong) Shop.type.bodyBold else Shop.type.lead,
            color = if (strong) Colours.ink else colour,
            modifier = Modifier.weight(1f),
        )
        Text(
            (if (off) "−" else "") + formatNpr(paisa, t.language),
            Modifier.outOfDateSoon(late),
            style = if (strong) Shop.type.price else Shop.type.label,
            color = colour,
        )
    }
}

/** The bar at the bottom of cart and checkout: what it costs, and the one button that goes on. [above] both
 *  is room for a line about them. */
@Composable
fun ActionBar(
    words: String,
    paisa: Long,
    button: String,
    onClick: () -> Unit,
    enabled: Boolean,
    modifier: Modifier = Modifier,
    amount: Modifier = Modifier,
    above: @Composable () -> Unit = {},
) {
    val t = LocalTexts.current
    Surface(modifier, color = Colours.white, shadowElevation = 8.dp) {
        Column(
            Modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = SIDE, vertical = 10.dp),
            Arrangement.spacedBy(6.dp),
        ) {
            above()
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                Column(Modifier.weight(1f).then(amount).semantics(mergeDescendants = true) {}) {
                    Text(words, style = Shop.type.small, color = Colours.inkSoft)
                    Text(formatNpr(paisa, t.language), Modifier.changed(paisa), style = Shop.type.price)
                }
                MainButton(button, onClick, Modifier.weight(1.3f), enabled)
            }
        }
    }
}
