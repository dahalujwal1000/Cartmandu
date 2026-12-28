package com.cartmandu.shop.ui.checkout

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathMeasure
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.ui.ARRIVE_MS
import com.cartmandu.shop.ui.theme.Colours
import kotlinx.coroutines.delay

private const val DRAW_MS = 400

/** The corners of the tick, as parts of its box. */
private val START = Offset(0.29f, 0.52f)
private val TURN = Offset(0.44f, 0.67f)
private val END = Offset(0.72f, 0.36f)

/** The order is in: drawn once, and felt once. */
@Composable
fun Tick() {
    val touch = LocalHapticFeedback.current
    var drawn by rememberSaveable { mutableStateOf(false) }
    val pen = remember { Animatable(if (drawn) 1f else 0f) }
    LaunchedEffect(Unit) {
        if (drawn) return@LaunchedEffect
        delay(ARRIVE_MS.toLong()) // first the page comes in
        drawn = true
        touch.performHapticFeedback(HapticFeedbackType.Confirm)
        pen.animateTo(1f, tween(DRAW_MS))
    }
    Canvas(Modifier.size(48.dp)) {
        fun at(part: Offset) = Offset(part.x * size.width, part.y * size.height)
        val line = Path().apply {
            at(START).let { moveTo(it.x, it.y) }
            at(TURN).let { lineTo(it.x, it.y) }
            at(END).let { lineTo(it.x, it.y) }
        }
        val way = PathMeasure().apply { setPath(line, false) }
        val sofar = Path().also { way.getSegment(0f, way.length * pen.value, it) }
        drawCircle(Colours.gold, style = Stroke(2.dp.toPx()), radius = size.minDimension / 2 - 1.dp.toPx())
        drawPath(sofar, Colours.gold, style = Stroke(4.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
}
