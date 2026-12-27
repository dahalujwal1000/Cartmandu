package com.cartmandu.shop.ui.parts

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Checkbox
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.rules.formatNumber
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

/** One of several ways, in a box of its own. The whole box can be tapped. */
@Composable
fun ChoiceBox(
    on: Boolean,
    onChoose: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    content: @Composable ColumnScope.() -> Unit,
) {
    Surface(
        selected = on,
        onClick = onChoose,
        modifier = modifier.fillMaxWidth().semantics { role = Role.RadioButton },
        enabled = enabled,
        shape = Corners.card,
        color = if (on) {
            Colours.navyWash
        } else if (enabled) {
            Colours.white
        } else {
            Colours.creamShade
        },
        contentColor = if (enabled) Colours.ink else Colours.inkSoft,
        border = BorderStroke(if (on) 2.dp else 1.dp, if (on) Colours.navyAction else Colours.rule),
    ) {
        Row(
            Modifier.heightIn(min = 56.dp).padding(horizontal = 14.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            RadioButton(on, onClick = null, enabled = enabled)
            Column(Modifier.weight(1f), content = content)
        }
    }
}

/** A box to tick, with its words. Both can be tapped. */
@Composable
fun TickRow(words: String, on: Boolean, onChange: (Boolean) -> Unit, modifier: Modifier = Modifier) {
    Row(
        modifier.fillMaxWidth().toggleable(on, role = Role.Checkbox, onValueChange = onChange).heightIn(min = 48.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Checkbox(on, onCheckedChange = null)
        Text(words, style = Shop.type.body, modifier = Modifier.weight(1f))
    }
}

/** How many: one less, the number, one more. */
@Composable
fun Stepper(value: Int, most: Int, onChange: (Int) -> Unit, modifier: Modifier = Modifier) {
    val t = LocalTexts.current
    val spoken = "${t("cart.quantityLabel")}: ${formatNumber(value.toLong(), t.language)}"
    Surface(modifier, Corners.small, Colours.white, Colours.ink, border = BorderStroke(1.dp, Colours.border)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            RoundIcon(Icons.minus, t("app.fewer"), { onChange(value - 1) }, enabled = value > 1)
            Text(
                formatNumber(value.toLong(), t.language),
                style = Shop.type.label,
                textAlign = TextAlign.Center,
                modifier = Modifier.defaultMinSize(minWidth = 26.dp).semantics {
                    contentDescription = spoken
                    liveRegion = LiveRegionMode.Polite
                },
            )
            RoundIcon(Icons.plus, t("app.more"), { onChange(value + 1) }, enabled = value < most)
        }
    }
}

enum class Tone(val ground: Color, val ink: Color) {
    BAD(Colours.madderWash, Colours.madder),
    LOOK(Colours.goldPale, Colours.goldInk),
    GOOD(Colours.juniperWash, Colours.juniperInk),
}

/** Something the buyer should read now. A screen reader says it at once. */
@Composable
fun Note(words: String, tone: Tone, modifier: Modifier = Modifier) {
    Text(
        words,
        style = Shop.type.lead,
        color = tone.ink,
        modifier = modifier.fillMaxWidth().background(tone.ground, Corners.small)
            .padding(horizontal = 12.dp, vertical = 10.dp).semantics { liveRegion = LiveRegionMode.Polite },
    )
}

/** What happens, one thing after the other. */
@Composable
fun NumberedSteps(steps: List<Pair<String, String>>, modifier: Modifier = Modifier) {
    val t = LocalTexts.current
    Column(modifier, verticalArrangement = Arrangement.spacedBy(16.dp)) {
        steps.forEachIndexed { i, (what, why) ->
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Box(Modifier.size(32.dp).background(Colours.goldWash, CircleShape), Alignment.Center) {
                    Text(formatNumber(i + 1L, t.language), style = Shop.type.label, color = Colours.goldInk)
                }
                Column(Modifier.weight(1f)) {
                    Text(what, style = Shop.type.bodyBold)
                    Text(why, style = Shop.type.lead, color = Colours.inkSoft)
                }
            }
        }
    }
}
