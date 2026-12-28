package com.cartmandu.shop.ui

import android.graphics.Bitmap
import androidx.activity.BackEventCompat
import androidx.activity.ComponentActivity
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import com.cartmandu.shop.data.Address
import com.cartmandu.shop.data.ProductImage
import com.cartmandu.shop.ui.theme.Colours
import kotlin.math.abs
import mockwebserver3.MockResponse
import okio.Buffer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.robolectric.annotation.GraphicsMode

/** Pages lie on top of each other while one takes the place of the other. */
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class SlideTest : ScreenTest() {
    /** Where something is in each picture of the next [ms], as long as it is there. */
    private fun film(ms: Long, where: () -> Float?): List<Float> {
        val seen = List((ms / FRAME_MS).toInt()) {
            screen.mainClock.advanceTimeByFrame()
            where()
        }
        screen.mainClock.autoAdvance = true
        return seen.filterNotNull()
    }

    private fun stopTheClock() {
        screen.waitForIdle()
        screen.mainClock.autoAdvance = false
    }

    private val field = hasSetTextAction() and hasContentDescription("Search products")

    private fun left(words: String) =
        screen.onAllNodesWithText(words).fetchSemanticsNodes().firstOrNull()?.positionInRoot?.x

    private fun moves(what: String, seen: List<Float>) =
        assertTrue("$what in steps, not at once: $seen", seen.distinct().size > 4)

    @Test
    fun `the page below doesn't shine through`() {
        start()
        sees("Khukuri")
        screen.mainClock.autoAdvance = false
        screen.runOnUiThread { nav.navigate(Route.Track) }
        screen.mainClock.advanceTimeBy(IN_THE_MIDDLE_MS)
        val picture = screen.onRoot().captureToImage().toPixelMap()
        // The new page covers the right side by now. Its form ends in the middle, and below it is nothing.
        val colours = (picture.height / 2 until picture.height * 9 / 10 step 2).flatMap { y ->
            (picture.width * 4 / 10 until picture.width step 2).map { x -> picture[x, y] }
        }
        assertEquals(setOf(Colours.cream), colours.toSet())
    }

    @Test
    fun `the search fades in and out, its field stays where it is`() {
        start()
        sees("Khukuri")
        stopTheClock()
        screen.runOnUiThread { nav.navigate(Route.Search()) }
        val coming = film(400) { screen.onAllNodes(field).fetchSemanticsNodes().firstOrNull()?.positionInRoot?.x }
        assertEquals("the field: $coming", 1, coming.distinct().size)
        stopTheClock()
        screen.runOnUiThread { nav.popBackStack() }
        val back = film(400) { screen.onAllNodes(field).fetchSemanticsNodes().firstOrNull()?.positionInRoot?.x }
        assertTrue("it is still there for a moment", back.isNotEmpty())
        assertEquals("the field: $back", 1, back.distinct().size)
    }

    @Test
    fun `the keyboard goes as soon as a suggestion is tapped`() {
        start("/")
        sees("Khukuri")
        screen.runOnIdle { nav.navigate(Route.Search()) }
        screen.onNode(field).performTextInput("shoes")
        val found = hasText("Goldstar 032 Shoes") and hasClickAction()
        until("the suggestion") { screen.onAllNodes(found).fetchSemanticsNodes().isNotEmpty() }
        assertEquals(0, keyboard.hidden)
        screen.onAllNodes(found).onFirst().performClick()
        assertEquals(1, keyboard.hidden)
        sees("Add to cart")
    }

    @Test
    fun `the last look slides in from the right, and the address comes back from the left`() {
        signedIn()
        fake.till.addresses += Address(
            "home", "Sita Rai", "9812345678", "Bagmati", "Kathmandu", "Kathmandu", 4, "Baluwatar", "Blue gate", true, emptyList(),
        )
        start("/products/goldstar-032?variant=v-41")
        tap("Buy now")
        sees("Sita Rai")
        stopTheClock()
        screen.onNodeWithText("Continue").performClick()
        until("the price") {
            screen.mainClock.advanceTimeByFrame()
            left("Delivering to") != null
        }
        val coming = film(500) { left("Delivering to") }
        moves("the last look", coming)
        assertEquals("from the right: $coming", coming.sortedDescending(), coming)
        stopTheClock()
        screen.onNodeWithText("Change").performClick()
        val back = film(500) { left("1. Delivery address") }
        moves("the address", back)
        assertEquals("from the left: $back", back.sorted(), back)
    }

    private fun redPhotos() {
        val photo = Buffer().also { file ->
            Bitmap.createBitmap(200, 200, Bitmap.Config.ARGB_8888).apply { eraseColor(android.graphics.Color.RED) }
                .compress(Bitmap.CompressFormat.PNG, 100, file.outputStream())
        }
        fake.instead["/a"] = { MockResponse.Builder().body(photo.clone()).addHeader("Content-Type", "image/png").build() }
        val image = ProductImage("/a.png", "/a.png", "Shoes")
        fake.detail = fake.detail.copy(images = listOf(image, image))
        fake.shelf = fake.shelf.map { if (it.slug == fake.detail.slug) it.copy(image = image) else it }
    }

    /** How high the red photo is. A page that slides in has it in full from the start. */
    private fun height(): Float {
        val map = screen.onRoot().captureToImage().toPixelMap()
        return (0 until map.width step 16).maxOf { x -> (0 until map.height step 4).count { y -> red(map[x, y]) } * 4f }
    }

    private fun red(it: Color) = abs(it.red - 1f) + it.green + it.blue < NEAR

    @Test
    fun `the photo travels from the card to the page, and back again`() {
        redPhotos()
        start("/products")
        sees("Goldstar 032 Shoes")
        until("the photo") { height() > 0 }
        val small = height()
        stopTheClock()
        screen.onAllNodes(hasText("Goldstar 032 Shoes") and hasClickAction()).onFirst().performClick()
        val growing = film(500, ::height)
        moves("the photo grows", growing)
        assertEquals("and never shrinks: $growing", growing.sorted(), growing)
        assertTrue("$growing", growing.first() <= small * 1.2f && growing.last() > small * 1.5f)
        sees("Add to cart")
        stopTheClock()
        screen.runOnUiThread { nav.popBackStack() }
        val shrinking = film(500, ::height)
        moves("the photo goes back", shrinking)
        assertEquals("$shrinking", small, shrinking.last(), 4f)
    }

    /** Free of the red photo at the right side of the screen. The list below has its card at the left. */
    private fun freeAtTheRight(): Float {
        val map = screen.onRoot().captureToImage().toPixelMap()
        val last = (map.width - 1 downTo 0).first { x -> (0 until map.height step 16).any { y -> red(map[x, y]) } }
        return (map.width - last).toFloat()
    }

    /** How far the upper page is away from the side of the screen: its arrow tells. */
    private fun margin() = screen.onAllNodesWithContentDescription("Back").fetchSemanticsNodes().maxOf { it.positionInRoot.x }

    @Test
    fun `a page that is swiped away takes its photo along`() {
        redPhotos()
        fake.shelf = listOf(fake.shelf.first())
        start("/products")
        sees("Goldstar 032 Shoes")
        until("the photo") { height() > 0 }
        tap("Goldstar 032 Shoes")
        sees("Add to cart")
        later(500)
        val finger = (nav.context as ComponentActivity).onBackPressedDispatcher
        stopTheClock()
        val before = margin()
        fun event(way: Float) = BackEventCompat(way * 300, 800f, way, BackEventCompat.EDGE_LEFT)
        screen.runOnUiThread { finger.dispatchOnBackStarted(event(0f)) }
        for (way in 1..5) {
            screen.runOnUiThread { finger.dispatchOnBackProgressed(event(way / 10f)) }
            screen.mainClock.advanceTimeBy(100)
            screen.waitForIdle()
        }
        val margin = margin() - before
        assertTrue("the page shrinks: $margin", margin > 40)
        assertEquals("the photo fills its page", margin, freeAtTheRight(), 12f)
        // Held, and then not swiped away after all.
        screen.runOnUiThread { finger.dispatchOnBackCancelled() }
        screen.mainClock.autoAdvance = true
        sees("Add to cart")
        // The arrow still sends the photo back to its card.
        val large = height()
        stopTheClock()
        screen.runOnUiThread { nav.popBackStack() }
        val shrinking = film(500, ::height)
        moves("the photo goes back", shrinking.filter { it < large })
    }

    private companion object {
        const val FRAME_MS = 16L
        const val IN_THE_MIDDLE_MS = 130L
        const val NEAR = 0.12f
    }
}
