package com.cartmandu.shop.ui.parts

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.SheetValue
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.offset
import com.cartmandu.shop.ui.LocalPage
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.Shop

private const val LETTERS = 8

/** Room for a word or two in every line, also with large text. In a FlowRow, what stands beside the text
 *  goes under it when less than this is left. */
val leastWidth: Dp
    @Composable get() = with(LocalDensity.current) { Shop.type.label.fontSize.toDp() } * LETTERS

/** Takes back the margin of the page around it, for rows that scroll from edge to edge. */
fun Modifier.outOfMargin(margin: Dp): Modifier = layout { measurable, constraints ->
    val extra = margin.roundToPx() * 2
    val placeable = measurable.measure(constraints.offset(horizontal = extra))
    layout(placeable.width - extra, placeable.height) { placeable.place(-extra / 2, 0) }
}

/** A white box on the cream page. */
@Composable
fun Tile(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = Corners.card,
        color = Colours.white,
        contentColor = Colours.ink,
        border = BorderStroke(1.dp, Colours.rule),
    ) { Column(content = content) }
}

/** A part of a page: a heading in a box, and what belongs to it. */
@Composable
fun Part(title: String?, modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    Tile(modifier) {
        Column(Modifier.padding(14.dp), Arrangement.spacedBy(8.dp)) {
            if (title != null) Text(title, style = Shop.type.bodyBold, modifier = Modifier.semantics { heading() })
            content()
        }
    }
}

/** A sheet that slides up from the bottom. Back, a swipe down or a tap beside it closes it. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun Sheet(title: String, onClose: () -> Unit, content: @Composable ColumnScope.() -> Unit) {
    ModalBottomSheet(
        onDismissRequest = onClose,
        sheetState = rememberBottomSheetState(SheetValue.Hidden, setOf(SheetValue.Hidden, SheetValue.Expanded)),
        shape = Corners.sheet,
        containerColor = Colours.white,
        contentColor = Colours.ink,
    ) {
        Column(Modifier.navigationBarsPadding()) {
            Text(
                title,
                style = Shop.type.section,
                modifier = Modifier.padding(start = 20.dp, end = 20.dp, bottom = 12.dp).semantics { heading() },
            )
            // A window of its own: nothing in it can grow into a page.
            CompositionLocalProvider(LocalPage provides null) { content() }
        }
    }
}
