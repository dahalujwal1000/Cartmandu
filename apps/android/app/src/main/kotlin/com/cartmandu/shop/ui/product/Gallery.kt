package com.cartmandu.shop.ui.product

import androidx.compose.animation.core.animate
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.calculateCentroid
import androidx.compose.foundation.gestures.calculatePan
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.PointerInputScope
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChanged
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.min
import androidx.compose.ui.unit.toSize
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.zIndex
import coil3.compose.AsyncImage
import coil3.request.ImageRequest
import coil3.size.Size
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.data.ProductImage
import com.cartmandu.shop.rules.digits
import com.cartmandu.shop.ui.parts.Photo
import com.cartmandu.shop.ui.parts.RoundIcon
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

private const val TALL_SHARE = 0.6f
private const val LOW_SHARE = 0.36f
private const val MOST_ZOOM = 4f
private const val TAP_ZOOM = 2.5f
private const val GLIDE_MS = 200

/** Held sideways a phone is low: there the photo leaves most of it for the price. */
@Composable
fun gallerySide(): Dp {
    val window = LocalWindowInfo.current.containerDpSize
    return min(window.width, window.height * if (window.width > window.height) LOW_SHARE else TALL_SHARE)
}

/** Photos from edge to edge, to swipe. A tap shows them on the whole screen, and two fingers enlarge
 *  them where they are, over the page. [corner]: what lies on the photo at the top. */
@Composable
fun Gallery(images: List<ProductImage>, onOpen: (Int) -> Unit, corner: @Composable (Modifier) -> Unit) {
    val t = LocalTexts.current
    val pager = rememberPagerState { images.size }
    val zoom = remember { Zoom() }
    Box(Modifier.zIndex(if (zoom.on) 1f else 0f).fillMaxWidth().wrapContentWidth()) {
        val side = Modifier.size(gallerySide())
        if (images.isEmpty()) Photo(null, side)
        HorizontalPager(pager, side.enlarge(zoom, rememberCoroutineScope())) { page ->
            val enlarge = t("photos.enlarge", "n" to page + 1, "total" to images.size)
            Photo(
                images[page],
                Modifier.fillMaxSize().clickable(onClickLabel = enlarge) { onOpen(page) },
                full = true,
                name = images[page].alt,
            )
        }
        if (zoom.on) return@Box
        Counter(pager.currentPage, images.size, Modifier.align(Alignment.BottomEnd).padding(12.dp))
        corner(Modifier.align(Alignment.TopEnd).padding(4.dp))
    }
}

/** While two fingers are on it, nothing else moves: neither the page nor the next photo. When they
 *  let go it goes back to its place. */
private fun Modifier.enlarge(zoom: Zoom, scope: CoroutineScope) = pointerInput(zoom) {
    var goingBack: Job? = null
    awaitEachGesture {
        awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
        var began = false
        do {
            val event = awaitPointerEvent(PointerEventPass.Initial)
            if (!began && event.changes.count { it.pressed } > 1) {
                began = true
                goingBack?.cancel()
            }
            if (began) {
                zoom.change(event.calculateCentroid(useCurrent = false), event.calculateZoom(), event.calculatePan(), size)
                event.changes.forEach { it.consume() }
            }
        } while (event.changes.any { it.pressed })
        if (began) goingBack = scope.launch { zoom.goBack() }
    }
}.moved(zoom)

private fun Modifier.moved(zoom: Zoom?) = graphicsLayer {
    if (zoom == null) return@graphicsLayer
    scaleX = zoom.scale
    scaleY = zoom.scale
    translationX = zoom.offset.x
    translationY = zoom.offset.y
}

/** "2/5" */
@Composable
private fun Counter(page: Int, count: Int, modifier: Modifier) {
    if (count < 2) return
    val t = LocalTexts.current
    val spoken = t("photos.position", "n" to page + 1, "total" to count)
    Text(
        digits("${page + 1}/$count", t.language),
        style = Shop.type.smallBold,
        color = Colours.white,
        modifier = modifier.background(Color.Black.copy(alpha = 0.6f), Corners.pill)
            .padding(horizontal = 10.dp, vertical = 3.dp).semantics { contentDescription = spoken },
    )
}

/** The photos on the whole screen: swipe, spread two fingers or tap twice to zoom. Back closes it. */
@Composable
fun PhotoViewer(images: List<ProductImage>, start: Int, onClose: () -> Unit) {
    val t = LocalTexts.current
    val pager = rememberPagerState(start) { images.size }
    val zoom = remember { Zoom() }
    LaunchedEffect(pager.currentPage) { zoom.reset() }
    Dialog(onClose, DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        Box(Modifier.fillMaxSize().background(Color.Black)) {
            HorizontalPager(pager, Modifier.fillMaxSize(), userScrollEnabled = zoom.scale == 1f) { page ->
                WholePhoto(images[page], zoom.takeIf { page == pager.currentPage })
            }
            RoundIcon(
                Icons.cross,
                t("photos.close"),
                onClose,
                Modifier.align(Alignment.TopEnd).statusBarsPadding().padding(8.dp).background(Color.Black.copy(alpha = 0.5f), Corners.pill),
                tint = Colours.white,
            )
            Counter(pager.currentPage, images.size, Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(20.dp))
        }
    }
}

@Composable
private fun WholePhoto(image: ProductImage, zoom: Zoom?) {
    val shop = LocalShop.current
    val address = shop.api.address(image.url)
    val context = LocalContext.current
    AsyncImage(
        // The file's own size, because it can be zoomed.
        model = remember(address) { ImageRequest.Builder(context).data(address).size(Size.ORIGINAL).build() },
        contentDescription = image.alt,
        contentScale = ContentScale.Fit,
        modifier = Modifier.fillMaxSize()
            .pointerInput(zoom) { if (zoom != null) detectTapGestures(onDoubleTap = { zoom.toggle(it, size) }) }
            .pointerInput(zoom) { if (zoom != null) followFingers(zoom) }
            .moved(zoom),
    )
}

/** Two fingers zoom, and one moves a zoomed photo. One finger on a whole photo swipes to the next. */
private suspend fun PointerInputScope.followFingers(zoom: Zoom) = awaitEachGesture {
    awaitFirstDown(requireUnconsumed = false)
    do {
        val event = awaitPointerEvent()
        if (event.changes.count { it.pressed } > 1 || zoom.scale > 1f) {
            zoom.change(event.calculateCentroid(useCurrent = false), event.calculateZoom(), event.calculatePan(), size)
            event.changes.forEach { if (it.positionChanged()) it.consume() }
        }
    } while (event.changes.any { it.pressed })
}

/** How far a photo is enlarged, and where it was moved to. */
@Stable
class Zoom {
    var scale by mutableFloatStateOf(1f)
        private set
    var offset by mutableStateOf(Offset.Zero)
        private set

    val on by derivedStateOf { scale > 1f }

    suspend fun goBack() {
        val (from, at) = scale to offset
        animate(1f, 0f, animationSpec = tween(GLIDE_MS)) { left, _ ->
            scale = 1f + (from - 1f) * left
            offset = at * left
        }
    }

    fun reset() {
        scale = 1f
        offset = Offset.Zero
    }

    /** The point under the fingers stays under them, and the photo never leaves the screen. */
    fun change(at: Offset, by: Float, pan: Offset, screen: IntSize) {
        val next = (scale * by).coerceIn(1f, MOST_ZOOM)
        val middle = Offset(screen.width / 2f, screen.height / 2f)
        val point = if (at == Offset.Unspecified) middle else at
        val moved = (offset - (point - middle)) * (next / scale) + (point - middle) + pan
        val most = screen.toSize() * ((next - 1f) / 2f)
        scale = next
        offset = Offset(moved.x.coerceIn(-most.width, most.width), moved.y.coerceIn(-most.height, most.height))
    }

    fun toggle(at: Offset, screen: IntSize) {
        if (scale > 1f) reset() else change(at, TAP_ZOOM, Offset.Zero, screen)
    }
}
