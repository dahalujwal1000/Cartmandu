package com.cartmandu.shop.ui.product

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.calculateCentroid
import androidx.compose.foundation.gestures.calculatePan
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.PagerState
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.min
import androidx.compose.ui.unit.toSize
import androidx.compose.ui.zIndex
import com.cartmandu.shop.data.ProductImage
import com.cartmandu.shop.rules.digits
import com.cartmandu.shop.ui.parts.Photo
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop
import com.cartmandu.shop.ui.travels

private const val TALL_SHARE = 0.6f
private const val LOW_SHARE = 0.36f

/** Held sideways a phone is low: there the photo leaves most of it for the price. */
@Composable
fun gallerySide(): Dp {
    val window = LocalWindowInfo.current.containerDpSize
    return min(window.width, window.height * if (window.width > window.height) LOW_SHARE else TALL_SHARE)
}

/** The photos of the page, and the large one that comes out of them. */
@Stable
class Photos(val pager: PagerState) {
    /** Which one is open on the whole screen. */
    var viewing by mutableStateOf<Int?>(null)

    /** The photo is on the whole screen, and its place on the page empty. */
    var away by mutableStateOf(false)

    /** Where they are, for the large one. Nobody waits for it, so it is no state. */
    var place = Rect.Zero

    companion object {
        /** The open photo, when the phone is turned to the side. */
        fun saver(pager: PagerState) = Saver<Photos, Int>(
            save = { it.viewing ?: NOTHING_OPEN },
            restore = { open -> Photos(pager).apply { viewing = open.takeIf { it != NOTHING_OPEN } } },
        )

        private const val NOTHING_OPEN = -1
    }
}

@Composable
fun rememberPhotos(count: Int): Photos {
    val now by rememberUpdatedState(count)
    val pager = rememberPagerState { now }
    return rememberSaveable(saver = Photos.saver(pager)) { Photos(pager) }
}

/** Photos from edge to edge, to swipe. A tap shows them on the whole screen, and two fingers enlarge
 *  them where they are, over the page. The first one came from a card with the same [ticket].
 *  [corner]: what lies on the photo at the top. */
@Composable
fun Gallery(images: List<ProductImage>, photos: Photos, ticket: String?, corner: @Composable (Modifier) -> Unit) {
    val t = LocalTexts.current
    val pager = photos.pager
    val zoom = rememberZoom()
    Box(Modifier.zIndex(if (zoom.on) 1f else 0f).fillMaxWidth().wrapContentWidth()) {
        val side = Modifier.size(gallerySide()).onGloballyPositioned {
            photos.place = Rect(it.localToWindow(Offset.Zero), it.size.toSize())
        }
        if (images.isEmpty()) Photo(null, side)
        val travelling = Modifier.travels(ticket.takeIf { pager.currentPage == 0 }, RectangleShape)
        HorizontalPager(pager, travelling.then(side).graphicsLayer { alpha = if (photos.away) 0f else 1f }.enlarge(zoom)) { page ->
            val enlarge = t("photos.enlarge", "n" to page + 1, "total" to images.size)
            Photo(
                images[page],
                Modifier.fillMaxSize().clickable(onClickLabel = enlarge) { photos.viewing = page },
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
private fun Modifier.enlarge(zoom: Zoom) = pointerInput(zoom) {
    awaitEachGesture {
        awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
        var began = false
        do {
            val event = awaitPointerEvent(PointerEventPass.Initial)
            if (event.changes.count { it.pressed } > 1) began = true
            if (began) {
                zoom.change(event.calculateCentroid(useCurrent = false), event.calculateZoom(), event.calculatePan(), size)
                event.changes.forEach { it.consume() }
            }
        } while (event.changes.any { it.pressed })
        if (began) zoom.goBack()
    }
}.moved(zoom)

/** "2/5" */
@Composable
fun Counter(page: Int, count: Int, modifier: Modifier) {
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
