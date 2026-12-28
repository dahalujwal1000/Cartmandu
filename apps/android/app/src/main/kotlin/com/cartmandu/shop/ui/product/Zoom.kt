package com.cartmandu.shop.ui.product

import androidx.compose.animation.core.animate
import androidx.compose.animation.core.tween
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.lerp
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.toSize
import androidx.compose.ui.util.lerp
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

private const val MOST_ZOOM = 4f
private const val TAP_ZOOM = 2.5f
private const val GLIDE_MS = 200

@Composable
fun rememberZoom(): Zoom {
    val scope = rememberCoroutineScope()
    return remember { Zoom(scope) }
}

/** How far a photo is enlarged, and where it was moved to. Under the fingers it follows them; by
 *  itself it glides, and a finger can catch it on the way. */
@Stable
class Zoom(private val scope: CoroutineScope) {
    var scale by mutableFloatStateOf(1f)
        private set
    var offset by mutableStateOf(Offset.Zero)
        private set
    private var gliding: Job? = null

    val on by derivedStateOf { scale > 1f }

    fun reset() {
        gliding?.cancel()
        set(1f to Offset.Zero)
    }

    fun change(at: Offset, by: Float, pan: Offset, screen: IntSize) {
        gliding?.cancel()
        set(aim(at, by, pan, screen))
    }

    /** Two quick taps: closer to what was tapped, or back. */
    fun toggle(at: Offset, screen: IntSize) = if (on) goBack() else glide(aim(at, TAP_ZOOM, Offset.Zero, screen))

    fun goBack() = glide(1f to Offset.Zero)

    /** The point under the fingers stays under them, and the photo never leaves the screen. */
    private fun aim(at: Offset, by: Float, pan: Offset, screen: IntSize): Pair<Float, Offset> {
        val next = (scale * by).coerceIn(1f, MOST_ZOOM)
        val middle = Offset(screen.width / 2f, screen.height / 2f)
        val point = if (at == Offset.Unspecified) middle else at
        val moved = (offset - (point - middle)) * (next / scale) + (point - middle) + pan
        val most = screen.toSize() * ((next - 1f) / 2f)
        return next to Offset(moved.x.coerceIn(-most.width, most.width), moved.y.coerceIn(-most.height, most.height))
    }

    private fun glide(to: Pair<Float, Offset>) {
        gliding?.cancel()
        val from = scale to offset
        gliding = scope.launch {
            animate(0f, 1f, animationSpec = tween(GLIDE_MS)) { way, _ ->
                set(lerp(from.first, to.first, way) to lerp(from.second, to.second, way))
            }
        }
    }

    private fun set(to: Pair<Float, Offset>) {
        scale = to.first
        offset = to.second
    }
}

fun Modifier.moved(zoom: Zoom?): Modifier = graphicsLayer {
    if (zoom == null) return@graphicsLayer
    scaleX = zoom.scale
    scaleY = zoom.scale
    translationX = zoom.offset.x
    translationY = zoom.offset.y
}
