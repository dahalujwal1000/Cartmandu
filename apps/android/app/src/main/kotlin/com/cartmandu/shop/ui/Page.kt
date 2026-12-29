package com.cartmandu.shop.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.geometry.lerp
import androidx.compose.ui.geometry.toRect
import androidx.compose.ui.graphics.ClipOp
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.GraphicsLayerScope
import androidx.compose.ui.graphics.Outline
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.zIndex
import androidx.navigation.NavBackStackEntry
import androidx.navigation.NavDeepLink
import androidx.navigation.NavGraphBuilder
import androidx.navigation.compose.composable
import com.cartmandu.shop.ui.theme.Colours

// Everything about two pages that change places comes from one number: how far the upper one is on its
// way, from 0 at its card to 1 in its place. So nothing can run ahead of anything else, and forwards, back
// and under the finger look the same.

/** The words of the lower page are gone before those of the upper one come. */
private fun oldWords(way: Float) = 1 - part(way, 0f, 0.3f)

private fun newWords(way: Float) = part(way, 0.35f, 0.8f)

/** The box is solid soon after it has left the card, and lets it through again just before the end. With
 *  the same photo on both that is later, or one would see it twice. */
private fun solid(way: Float, photo: Boolean) = part(way, 0f, if (photo) 0.07f else 0.17f)

private fun newBar(way: Float) = part(way, 0f, 0.5f)

private fun part(way: Float, from: Float, to: Float) = ((way - from) / (to - from)).coerceIn(0f, 1f)

/** The page below gets a little darker, or one couldn't see where the growing one ends. */
private const val SHADE = 0.14f

/** A page without a card to grow from comes from the side: one part of its width of this many. */
const val GLIDE_SHARE = 10

/** As round as a card (Corners.card), until the page is as large as the screen. */
private val ROUND = 12.dp

private const val TICKET = "opened with"

/** What was tapped to open this page. The page remembers it for the way back. */
var NavBackStackEntry.ticket: String?
    get() = savedStateHandle[TICKET]
    set(ticket) = savedStateHandle.set(TICKET, ticket)

inline fun <reified T : Any> NavGraphBuilder.page(
    deepLinks: List<NavDeepLink> = emptyList(),
    noinline content: @Composable (NavBackStackEntry) -> Unit,
) = composable<T>(deepLinks = deepLinks) { entry ->
    InPages(entry.id, entry.ticket) { page -> Box(Modifier.fillMaxSize().ground(page)) { content(entry) } }
}

/** A page lies on a ground of its own, so that nothing shines through. On its way the one below can be
 *  seen around it. */
fun Modifier.ground(page: OnePage): Modifier = layout { measurable, constraints ->
    val content = measurable.measure(constraints)
    layout(content.width, content.height) { if (!page.gone) content.place(0, 0) }
}.drawBehind {
    if (page.away == 0f) {
        drawRect(Colours.cream)
    } else if (page.card != null) {
        drawRect(Colours.ink, alpha = (1 - page.away) * SHADE)
    }
}.then(if (page.deaf) Modifier.untouchable() else Modifier)

/** A second quick tap must not open a second page. */
private fun Modifier.untouchable() = pointerInput(Unit) {
    awaitPointerEventScope {
        while (true) awaitPointerEvent(PointerEventPass.Initial).changes.forEach { it.consume() }
    }
}

/** A bar, and a page below it. When pages change places the bar stays where it is, and only what is
 *  [below] grows or glides. */
@Composable
fun Screen(
    bar: @Composable () -> Unit,
    modifier: Modifier = Modifier,
    ground: Color = Colours.cream,
    below: @Composable ColumnScope.() -> Unit,
) {
    val page = LocalPage.current
    Column(modifier.fillMaxSize()) {
        val place = Modifier.fillMaxWidth().weight(1f)
        if (page == null) {
            bar()
            Column(place.background(ground), content = below)
        } else {
            Box(Modifier.zIndex(1f).graphicsLayer { alpha = newBar(1 - page.away) }) { bar() }
            Box(place.onPlaced { page.body = it }.clipToBounds()) {
                Box(Modifier.fillMaxSize().graphicsLayer { move(page) }.background(ground).onPlaced { page.sheet = it }) {
                    Column(Modifier.fillMaxSize(), content = below)
                    Box(Modifier.matchParentSize().veils(page, ground))
                }
            }
        }
    }
}

private fun GraphicsLayerScope.move(page: OnePage) {
    val card = page.card
    val above = page.above
    if (page.away == 0f) {
        if (above != null && above.card == null) translationX = (above.away - 1) * size.width / GLIDE_SHARE
    } else if (card == null) {
        alpha = newWords(1 - page.away)
        translationX = page.away * size.width / GLIDE_SHARE
    } else {
        // A row has only a small photo; on a card it is as wide as the card.
        val samePhoto = page.photo?.isAttached == true && card.height > card.width
        growOutOf(card, 1 - page.away, samePhoto)
    }
}

/** What is in the page is only drawn smaller, not laid out again for every picture. */
private fun GraphicsLayerScope.growOutOf(card: Rect, way: Float, photo: Boolean) {
    val now = lerp(card, size.toRect(), way)
    val scale = now.width / size.width
    alpha = solid(way, photo)
    transformOrigin = TransformOrigin(0f, 0f)
    scaleX = scale
    scaleY = scale
    translationX = now.left
    translationY = now.top
    clip = true
    shape = Top(now.height / scale, ROUND.toPx() * (1 - way) / scale)
}

/** The upper part of a page, [height] high. */
private class Top(private val height: Float, private val radius: Float) : Shape {
    override fun createOutline(size: Size, layoutDirection: LayoutDirection, density: Density) =
        Outline.Rounded(RoundRect(Rect(0f, 0f, size.width, height), CornerRadius(radius)))
}

/** How well the words of a page can be read. */
private fun words(page: OnePage): Float {
    if (page.away > 0f) return newWords(1 - page.away)
    return page.above?.let { oldWords(1 - it.away) } ?: 1f
}

/** Hides the words without making them see-through one by one. The photo stays, and so does everything on
 *  a page that another one grows over. */
private fun Modifier.veils(page: OnePage, ground: Color) = graphicsLayer().drawBehind {
    val veil = 1 - words(page)
    // A page that glides comes as a whole, and one that is covered stays as it is.
    val covers = page.away > 0f
    val grows = if (covers) page.card != null else page.above?.card != null
    if (veil == 0f || covers != grows) return@drawBehind
    val photo = page.photo?.takeIf { it.isAttached && covers }?.let { page.sheet?.localBoundingBoxOf(it, clipBounds = false) }
    if (photo == null) {
        drawRect(ground, alpha = veil)
    } else {
        clipRect(photo.left, photo.top, photo.right, photo.bottom, ClipOp.Difference) { drawRect(ground, alpha = veil) }
    }
}

/** What is written in the bar goes before that of the next page comes. If the next page has the same
 *  [title] at the same place, it stays. */
@Composable
fun Modifier.isTitle(title: String): Modifier {
    val page = LocalPage.current ?: return this
    return onPlaced { page.title = title to it.positionInRoot().x }.graphicsLayer {
        val stays = page.pages.shown.all { it.title == page.title }
        alpha = if (stays) 1f else words(page)
    }
}
