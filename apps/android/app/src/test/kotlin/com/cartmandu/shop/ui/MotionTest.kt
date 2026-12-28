package com.cartmandu.shop.ui

import android.graphics.Bitmap
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.click
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isDialog
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import com.cartmandu.shop.data.ProductImage
import com.cartmandu.shop.order
import com.cartmandu.shop.ui.theme.Colours
import kotlin.math.abs
import mockwebserver3.MockResponse
import okio.Buffer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.robolectric.annotation.GraphicsMode

/** Small movements that answer the finger or bridge a change (docs/app-vs-daraz.md, 34 to 41 and 54). */
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class MotionTest : ScreenTest() {
    /** What [look] sees in each picture of the next [ms]. */
    private fun <T> film(ms: Long, look: () -> T): List<T> {
        screen.mainClock.autoAdvance = false
        val seen = List((ms / FRAME_MS).toInt()) {
            screen.mainClock.advanceTimeByFrame()
            look()
        }
        screen.mainClock.autoAdvance = true
        return seen
    }

    /** From now on time only goes on when the test says so. */
    private fun stopTheClock() {
        screen.waitForIdle()
        screen.mainClock.autoAdvance = false
    }

    private fun SemanticsNodeInteraction.count(colour: Color): Int {
        val map = captureToImage().toPixelMap()
        return map.buffer.count { near(Color(it), colour) }
    }

    private fun near(a: Color, b: Color) = abs(a.red - b.red) + abs(a.green - b.green) + abs(a.blue - b.blue) < NEAR

    private fun moves(what: String, seen: List<Number>) =
        assertTrue("$what in steps, not at once: $seen", seen.distinct().size > 4)

    private val toCart get() = screen.onNode(hasText("Add to cart") and hasClickAction())

    private fun SemanticsNodeInteraction.edge() = captureToImage().toPixelMap().let { it[3, it.height / 2] }

    private fun openShoes() {
        start("/products/goldstar-032?variant=v-41")
        until("the price") { toCart.edge() == Colours.navyAction }
    }

    @Test
    fun `a button gives a little under the finger`() {
        openShoes()
        toCart.performTouchInput { down(center) }
        screen.mainClock.advanceTimeBy(300)
        assertEquals(Colours.white, toCart.edge())
        toCart.performTouchInput { up() }
        until("back in its place") { toCart.edge() == Colours.navyAction }
    }

    @Test
    fun `without animations a button only changes its shade`() {
        animations = 0f
        openShoes()
        toCart.performTouchInput { down(center) }
        screen.mainClock.advanceTimeBy(300)
        assertNotEquals(Colours.white, toCart.edge())
        toCart.performTouchInput { up() }
    }

    @Test
    fun `the heart fills with a small pop`() {
        signedIn()
        start("/products/goldstar-032")
        val heart = hasContentDescription("Save Goldstar 032 Shoes to your wishlist") and hasClickAction()
        until("the heart") { screen.onAllNodes(heart).fetchSemanticsNodes().isNotEmpty() }
        later(300)
        stopTheClock()
        screen.onNode(heart).performClick()
        val red = film(320) { screen.onNode(heart).count(Colours.madder) }.filter { it > 0 }
        assertTrue("it starts smaller: $red", red.first() < red.last() * 0.9)
        moves("the heart grows", red)
    }

    private val cart get() = screen.onNode(hasContentDescription("Cart") and hasClickAction())

    @Test
    fun `the number on the cart hops when something was added`() {
        openShoes()
        tap("Add to cart")
        until("one in the cart") { shop.cart.count == 1 }
        later(500)
        stopTheClock()
        assertEquals("nothing moves by itself", 1, film(200) { cart.count(Colours.gold) }.distinct().size)
        stopTheClock()
        toCart.performClick()
        until("the server has it") { fake.till.items.single().quantity == 2 }
        val gold = film(600) {
            Thread.sleep(2) // the answer comes on another thread
            cart.count(Colours.gold)
        }
        assertTrue("larger for a moment: $gold", gold.max() > gold.last() * 1.1)
    }

    private fun twoInTheCart(second: String) {
        start("/products/goldstar-032?variant=v-41")
        tap("Add to cart")
        sees("Added to your cart.")
        val shoes = fake.till.items.single()
        fake.till.items = listOf(shoes, shoes.copy(id = "line-2", offerId = second, nameEn = "Khukuri", nameNe = null))
        tap("View cart")
        sees("Your cart (2 items)")
    }

    private fun closesTheGap() {
        fun top() = screen.onNodeWithText("Khukuri").fetchSemanticsNode().boundsInRoot.top
        val before = top()
        stopTheClock()
        screen.onNodeWithContentDescription("Remove Goldstar 032 Shoes").performClick()
        until("the server has it") { fake.till.items.size == 1 }
        val tops = film(700) {
            Thread.sleep(2)
            top()
        }
        moves("what is below glides up", tops.filter { it < before })
        assertEquals("and never back", tops.sortedDescending(), tops)
        seesNot("Goldstar 032 Shoes")
    }

    @Test
    fun `a removed line closes its gap`() {
        twoInTheCart("o-42-asha")
        closesTheGap()
    }

    @Test
    fun `the last line of a seller goes with its box`() {
        twoInTheCart("o-41-bina")
        closesTheGap()
        seesNot("Asha")
    }

    @Test
    fun `grey boxes fade into the products`() {
        val answer = fake.hold("/products")
        start("/products")
        sees("Filters")
        later(500)
        stopTheClock()
        answer.countDown()
        until("the products") {
            screen.mainClock.advanceTimeByFrame()
            screen.onAllNodes(hasText("Khukuri")).fetchSemanticsNodes().isNotEmpty()
        }
        val ink = film(250) {
            screen.onNodeWithText("Khukuri", useUnmergedTree = true).captureToImage().toPixelMap().buffer.minOf { Color(it).luminance() }
        }
        moves("the letters get darker", ink)
        assertTrue("$ink", ink.first() > ink.last() + 0.2f)
    }

    private fun openPhoto() {
        val photo = Buffer().also { file ->
            Bitmap.createBitmap(200, 200, Bitmap.Config.ARGB_8888).apply { eraseColor(android.graphics.Color.RED) }
                .compress(Bitmap.CompressFormat.PNG, 100, file.outputStream())
        }
        fake.instead["/a"] = { MockResponse.Builder().body(photo.clone()).addHeader("Content-Type", "image/png").build() }
        fake.detail = fake.detail.copy(images = List(2) { ProductImage("/a$it.png", "/a$it.png", "Shoes $it") })
        start("/products/goldstar-032")
        until("the photo") { screen.onRoot().count(Color.Red) > 1000 }
        later(400)
        stopTheClock()
        screen.onRoot().performTouchInput { click(ON_PHOTO) }
        until("the large photo") {
            screen.mainClock.advanceTimeByFrame()
            screen.onAllNodes(isDialog()).fetchSemanticsNodes().isNotEmpty()
        }
    }

    private val large get() = screen.onNode(isDialog())

    /** The first row of the red photo, and how many rows it has. */
    private fun rows(): Pair<Int, Int> {
        val map = large.captureToImage().toPixelMap()
        val red = (0 until map.height step 4).filter { near(map[map.width / 2, it], Color.Red) }
        return if (red.isEmpty()) 0 to 0 else red.first() to red.last() - red.first()
    }

    @Test
    fun `the large photo grows out of the small one, on white`() {
        openPhoto()
        val seen = film(500) { rows().first }.filter { it > 0 }
        moves("it comes from the page", seen)
        val map = large.captureToImage().toPixelMap()
        assertEquals(Color.White, map[map.width / 2, map.height / 6])
    }

    @Test
    fun `pulled down far enough the large photo closes`() {
        openPhoto()
        film(500) {}
        fun pull(far: Float) = large.performTouchInput {
            down(center)
            repeat(10) { moveBy(Offset(0f, far / 10), delayMillis = 60) }
            advanceEventTime(200)
            up()
        }
        pull(120f)
        later(500)
        screen.onNodeWithContentDescription("Close photos").assertExists("a short pull goes back")
        pull(700f)
        until("closed") { screen.onAllNodesWithContentDescription("Close photos").fetchSemanticsNodes().isEmpty() }
    }

    @Test
    fun `a double tap glides closer`() {
        openPhoto()
        film(500) {}
        stopTheClock()
        large.performTouchInput {
            click(center)
            advanceEventTime(80)
            click(center)
        }
        moves("the photo gets larger", film(400) { rows().second })
    }

    @Test
    fun `the tick of a placed order is drawn once, and felt`() {
        start()
        sees("Khukuri")
        stopTheClock()
        screen.runOnUiThread { nav.navigate(Route.Thanks("CM-1", listOf("CM-1-1"))) }
        val gold = film(1_200) { screen.onRoot().count(Colours.gold) }.drop(SLID_IN)
        moves("the tick", gold)
        assertEquals(listOf(HapticFeedbackType.Confirm), touch.felt)
        screen.runOnIdle { nav.navigate(Route.Track) }
        seesNot("Thank you!")
        screen.runOnIdle { nav.popBackStack() }
        sees("Thank you!")
        later(800)
        assertEquals("not again", 1, touch.felt.size)
    }

    @Test
    fun `the line of an order fills only when it got further`() {
        fake.till.placed.all += order("1001", "PLACED", "COD_PENDING", "SHIPPED")
        signedIn()
        start()
        sees("Khukuri")
        fun line(): List<Int> {
            stopTheClock()
            screen.runOnUiThread { nav.navigate(Route.Order("1001")) }
            until("the order") {
                screen.mainClock.advanceTimeByFrame()
                screen.onAllNodes(hasContentDescription("Done: Placed")).fetchSemanticsNodes().isNotEmpty()
            }
            return film(900) { screen.onRoot().count(Colours.gold) }.takeLast(MOVING_ON)
        }
        moves("the first time", line())
        screen.runOnIdle { nav.popBackStack() }
        sees("Khukuri")
        assertEquals("the same order again: nothing moves", 1, line().distinct().size)
    }

    private companion object {
        const val FRAME_MS = 16L
        const val SLID_IN = 20
        const val NEAR = 0.12f
        val ON_PHOTO = Offset(400f, 500f)

        /** The pictures after the page has come to its place, to the last part of a pixel. */
        const val MOVING_ON = 30
    }
}
