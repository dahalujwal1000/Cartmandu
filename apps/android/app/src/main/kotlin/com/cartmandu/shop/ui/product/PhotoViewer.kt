package com.cartmandu.shop.ui.product

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.animate
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.calculateCentroid
import androidx.compose.foundation.gestures.calculatePan
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.geometry.lerp
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.input.pointer.PointerInputScope
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChanged
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.unit.dp
import androidx.compose.ui.util.lerp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.DialogWindowProvider
import androidx.core.view.WindowCompat
import coil3.compose.AsyncImage
import coil3.compose.AsyncImagePainter
import coil3.request.ImageRequest
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.data.ProductImage
import com.cartmandu.shop.ui.parts.RoundIcon
import com.cartmandu.shop.ui.parts.discreet
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

private const val GROW_MS = 220
private const val BACK_MS = 200
private val EASE = CubicBezierEasing(0.2f, 0f, 0f, 1f)

/** Pulled down so far, or thrown down so fast, a photo closes. */
private val FAR = 120.dp
private val FAST = 800.dp

/** The photos on the whole screen: swipe, spread two fingers or tap twice to zoom. Back, the cross
 *  or pulling down closes it. It grows out of the photo at [from] and goes back there; while it is
 *  away, [onAway] says so. */
@Composable
fun PhotoViewer(images: List<ProductImage>, start: Int, from: Rect, onAway: (Boolean) -> Unit, onClose: (Int) -> Unit) {
    val t = LocalTexts.current
    val pager = rememberPagerState(start) { images.size }
    val zoom = rememberZoom()
    val scope = rememberCoroutineScope()
    // Turned to the side it is still open, and doesn't open a second time.
    var opened by rememberSaveable { mutableStateOf(false) }
    val sheet = remember { Lifted(scope, if (opened) 1f else 0f) }
    val close = {
        zoom.goBack()
        sheet.putBack(onAway) { onClose(pager.currentPage) }
    }
    LaunchedEffect(sheet) {
        opened = true
        sheet.lift(onAway)
    }
    LaunchedEffect(pager.currentPage) { zoom.reset() }
    Dialog(close, DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        OnWhite()
        val drag = rememberDraggableState { sheet.pull(it) }
        val (far, fast) = with(LocalDensity.current) { FAR.toPx() to FAST.toPx() }
        Box(
            Modifier.fillMaxSize()
                .drawBehind { drawRect(Colours.white, alpha = sheet.ground(size.height)) }
                .draggable(drag, Orientation.Vertical, enabled = !zoom.on, onDragStopped = { speed ->
                    if (sheet.pulled > far || speed > fast) close() else sheet.fallBack()
                }),
        ) {
            HorizontalPager(pager, Modifier.fillMaxSize().liftedFrom(from, sheet), userScrollEnabled = !zoom.on) { page ->
                WholePhoto(images[page], zoom.takeIf { page == pager.currentPage }, onShape = { if (page == start) sheet.shape = it })
            }
            val fading = Modifier.graphicsLayer { alpha = sheet.ground(sheet.height) }
            RoundIcon(
                Icons.cross,
                t("photos.close"),
                close,
                fading.align(Alignment.TopEnd).statusBarsPadding().padding(8.dp)
                    .background(Colours.white.copy(alpha = 0.92f), Corners.pill).border(1.dp, Colours.rule, Corners.pill),
            )
            Counter(pager.currentPage, images.size, fading.align(Alignment.BottomCenter).navigationBarsPadding().padding(20.dp))
        }
    }
}

/** The photo between its place on the page (0) and the whole screen (1), and how far it is pulled. */
@Stable
private class Lifted(private val scope: CoroutineScope, first: Float) {
    private val way = Animatable(first)
    var pulled by mutableFloatStateOf(0f)
        private set

    /** Width by height of the photo itself. */
    var shape by mutableFloatStateOf(1f)
    var height by mutableFloatStateOf(1f)
    private var closing = false

    val up: Float get() = way.value

    /** The page comes through the more, the further it is pulled. */
    fun ground(height: Float) = up * (1f - (pulled / height).coerceIn(0f, 1f))

    suspend fun lift(onAway: (Boolean) -> Unit) {
        if (up == 0f) withFrameNanos {} // now it lies over the small one
        onAway(true)
        way.animateTo(1f, tween(GROW_MS, easing = EASE))
    }

    fun putBack(onAway: (Boolean) -> Unit, onBack: () -> Unit) {
        if (closing) return
        closing = true
        scope.launch {
            way.animateTo(0f, tween(GROW_MS, easing = EASE))
            onAway(false)
            repeat(2) { withFrameNanos {} } // the page has its own photo again before this one goes
            onBack()
        }
    }

    fun pull(by: Float) {
        if (!closing) pulled = (pulled + by).coerceAtLeast(0f)
    }

    fun fallBack() {
        scope.launch { animate(pulled, 0f, animationSpec = tween(BACK_MS)) { now, _ -> pulled = now } }
    }
}

/** On the page the photo fills a square; on the whole screen all of it is seen. What is cut off
 *  there is cut off here at first. */
private fun Modifier.liftedFrom(from: Rect, sheet: Lifted) = drawWithContent {
    val cut = lerp(from, Rect(0f, 0f, size.width, size.height), sheet.up)
    if (sheet.up == 1f) drawContent() else clipRect(cut.left, cut.top, cut.right, cut.bottom) { this@drawWithContent.drawContent() }
}.graphicsLayer {
    sheet.height = size.height
    val way = sheet.up
    val width = minOf(size.width, size.height * sheet.shape)
    val small = from.width / minOf(width, width / sheet.shape)
    scaleX = lerp(small, 1f, way)
    scaleY = scaleX
    translationX = lerp(from.center.x - size.width / 2, 0f, way)
    translationY = lerp(from.center.y - size.height / 2, 0f, way) + sheet.pulled * way
}

/** Dark signs in the phone's own bars, and neither its shade nor its movement for windows. */
@Composable
private fun OnWhite() {
    val view = LocalView.current
    val window = (view.parent as? DialogWindowProvider)?.window ?: return
    SideEffect {
        window.setDimAmount(0f)
        window.setWindowAnimations(0)
        WindowCompat.getInsetsController(window, view).run {
            isAppearanceLightStatusBars = true
            isAppearanceLightNavigationBars = true
        }
    }
}

@Composable
private fun WholePhoto(image: ProductImage, zoom: Zoom?, onShape: (Float) -> Unit) {
    val shop = LocalShop.current
    val address = shop.api.address(image.url)
    val context = LocalContext.current
    fun measure(painter: Painter?) {
        val size = painter?.intrinsicSize ?: return
        if (size != Size.Unspecified && size.height > 0) onShape(size.width / size.height)
    }
    AsyncImage(
        // The file's own size, because it can be zoomed. Until it is here, the page's photo.
        model = remember(address) {
            ImageRequest.Builder(context).data(address).discreet(address).size(coil3.size.Size.ORIGINAL)
                .placeholderMemoryCacheKey(address).build()
        },
        contentDescription = image.alt,
        contentScale = ContentScale.Fit,
        onLoading = { state: AsyncImagePainter.State.Loading -> measure(state.painter) },
        onSuccess = { measure(it.painter) },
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
        if (event.changes.count { it.pressed } > 1 || zoom.on) {
            zoom.change(event.calculateCentroid(useCurrent = false), event.calculateZoom(), event.calculatePan(), size)
            event.changes.forEach { if (it.positionChanged()) it.consume() }
        }
    } while (event.changes.any { it.pressed })
}
