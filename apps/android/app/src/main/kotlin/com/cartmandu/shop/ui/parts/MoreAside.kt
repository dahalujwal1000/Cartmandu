package com.cartmandu.shop.ui.parts

import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.animateScrollBy
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.testTag
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Icons
import kotlinx.coroutines.launch

private const val STEP = 0.7f // of what can be seen: something of it stays on the screen
private val FADE = 28.dp

/** On the edges of a row that is swiped sideways: where more is hidden, the edge fades and has an arrow.
 *  They are for eyes and thumbs; TalkBack reaches everything in the row by itself. */
@Composable
fun BoxScope.MoreAside(row: ScrollState) {
    if (row.canScrollBackward) Edge(row, -STEP, Modifier.align(Alignment.CenterStart).rotate(HALF_TURN))
    if (row.canScrollForward) Edge(row, STEP, Modifier.align(Alignment.CenterEnd))
}

@Composable
private fun Edge(row: ScrollState, step: Float, modifier: Modifier) {
    val scope = rememberCoroutineScope()
    Box(
        modifier.fillMaxHeight()
            .background(Brush.horizontalGradient(0f to Color.Transparent, SOLID_FROM to Colours.cream))
            .padding(start = FADE),
        contentAlignment = Alignment.Center,
    ) {
        Box(
            Modifier.size(44.dp)
                // Before the click, which would else stay as a button without a name for TalkBack.
                .clearAndSetSemantics { testTag = if (step > 0) "more" else "back" }
                .clickable { scope.launch { row.animateScrollBy(step * row.viewportSize) } },
            contentAlignment = Alignment.Center,
        ) {
            Icon(Icons.chevron, contentDescription = null, modifier = Modifier.size(20.dp), tint = Colours.navyDeep)
        }
    }
}

private const val HALF_TURN = 180f
private const val SOLID_FROM = 0.45f
