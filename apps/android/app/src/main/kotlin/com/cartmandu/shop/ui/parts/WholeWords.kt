package com.cartmandu.shop.ui.parts

import androidx.compose.foundation.text.TextAutoSize
import androidx.compose.foundation.text.modifiers.TextAutoSizeLayoutScope
import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.floor

// When the phone has very large text, a long word can be wider than its place. It would be broken in the
// middle; here the text gets only as much smaller as it needs.

private const val LEAST_PX = 1f

/** `Text(…, autoSize = WholeWords(style.fontSize))`: small enough for the longest word. */
data class WholeWords(private val usual: TextUnit) : TextAutoSize {
    override fun TextAutoSizeLayoutScope.getFontSize(constraints: Constraints, text: AnnotatedString): TextUnit {
        var size = usual
        while (size.toPx() > LEAST_PX) {
            val longest = performLayout(constraints, text, size).multiParagraph.minIntrinsicWidth
            if (longest <= constraints.maxWidth) break
            // Whole pixels, so that every round is smaller than the one before.
            size = floor(size.toPx() * constraints.maxWidth / longest).toSp()
        }
        return size
    }
}

/** One size for [words] that stand side by side, each with a place of this [width] and [height]. */
@Composable
fun TextStyle.fitting(words: List<String>, width: Dp, height: Dp = Dp.Infinity): TextStyle {
    val measure = rememberTextMeasurer()
    val sizes = words.map { measure.measure(it, this, softWrap = false).size }
    return with(LocalDensity.current) {
        val share = minOf(width.toPx() / sizes.maxOf { it.width }, height.toPx() / sizes.maxOf { it.height })
        if (share >= 1) {
            this@fitting
        } else {
            copy(fontSize = (fontSize.toPx() * share).toSp(), lineHeight = (lineHeight.toPx() * share).toSp())
        }
    }
}

/** For a title in one line: smaller before it is cut off, but never smaller than is good to read. */
@Composable
fun oneLine(usual: TextUnit): TextAutoSize =
    TextAutoSize.StepBased(with(LocalDensity.current) { LEAST_TITLE.toSp() }, usual, stepSize = 1.sp)

private val LEAST_TITLE = 16.dp
