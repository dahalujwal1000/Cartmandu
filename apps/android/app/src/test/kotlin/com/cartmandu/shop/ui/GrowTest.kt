package com.cartmandu.shop.ui

import androidx.activity.BackEventCompat
import androidx.activity.ComponentActivity
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import kotlin.math.abs
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** A page grows out of what was tapped, and goes back into it. Without that it glides. */
class GrowTest : FilmTest() {
    private val shoes = hasText("Goldstar 032 Shoes") and hasClickAction()
    private val swipe get() = (nav.context as ComponentActivity).onBackPressedDispatcher

    private fun shelf(): Rect {
        redPhotos()
        start("/products")
        sees("Goldstar 032 Shoes")
        until("the photo") { photo() != Rect.Zero }
        return photo()
    }

    private fun tapShoes() {
        screen.onAllNodes(shoes).onFirst().performClick()
    }

    private fun back() {
        screen.runOnUiThread { swipe.onBackPressed() }
    }

    private fun open(page: Route) = screen.runOnUiThread { nav.navigate(page) }

    private fun assertNear(what: String, right: Rect, seen: Rect) = assertTrue(
        "$what: $seen, not $right",
        listOf(right.left - seen.left, right.top - seen.top, right.right - seen.right, right.bottom - seen.bottom).all { abs(it) <= 6f },
    )

    private fun onlyGrows(what: String, sizes: List<Float>) {
        moves(what, sizes)
        assertTrue("$what only grows: $sizes", sizes.zipWithNext().all { (a, b) -> b >= a - 1f })
    }

    @Test
    fun `a product grows out of its card, and goes back into it`() {
        val card = shelf()
        stopTheClock()
        tapShoes()
        val seen = film(700) { photo() to place("Buy now")?.width }
        // The card gives a little under the finger, and then the page grows out of it.
        onlyGrows("the photo", seen.map { it.first.width }.dropWhile { it <= card.width })
        assertNear("it starts where the card is", card, seen.first().first)
        val page = seen.mapNotNull { it.second }
        onlyGrows("its page", page)
        assertTrue("and is as small as the card at first: $page", page.first() < page.last() * 0.65f)
        sees("Add to cart")
        stopTheClock()
        back()
        val gone = film(700) { photo() to place("Buy now")?.width }
        onlyGrows("on the way back the photo", gone.map { -it.first.width })
        val going = gone.mapNotNull { it.second }
        onlyGrows("and its page", going.map { -it })
        assertTrue("until it is as small as the card: $going", going.last() < page.last() * 0.65f)
        assertNear("it ends where the card is", card, gone.last().first)
    }

    /** Taps [row], and looks how large something on its page is, in every picture. */
    private fun growsFrom(row: String, words: String) {
        until(row) { place(hasText(row) and hasClickAction()) != null }
        val tapped = checkNotNull(place(hasText(row) and hasClickAction()))
        stopTheClock()
        screen.onAllNodes(hasText(row) and hasClickAction()).onFirst().performClick()
        val seen = film(700) { place(words) }
        assertTrue("$row: $words", seen.isNotEmpty())
        val whole = seen.last().width
        onlyGrows("$row: $words", seen.map { it.width })
        assertEquals("$row: as wide as what was tapped", tapped.width / screenWidth(), seen.first().width / whole, 0.06f)
        sees(words)
        stopTheClock()
        back()
        val gone = film(700) { place(words)?.width }
        onlyGrows("$row, on the way back", gone.map { -it })
        assertEquals("$row: and as wide in the end", tapped.width / screenWidth(), gone.last() / whole, 0.06f)
    }

    private fun screenWidth() = picture().width.toFloat()

    @Test
    fun `rows and tiles open the same way`() {
        signedIn()
        start("/categories")
        tap("Men's Fashion")
        growsFrom("Men's Footwear", "Newest")
        open(Route.Account)
        growsFrom("Password & security", "Update password")
        growsFrom("Personal details", "Save changes")
    }

    @Test
    fun `the bar stays in its place`() {
        shelf()
        val arrow = hasContentDescription("Back")
        val before = checkNotNull(place(arrow))
        for (change in listOf(::tapShoes, ::back, { open(Route.Track) }, ::back)) {
            stopTheClock()
            change()
            val seen = film(600) { place(arrow) }
            assertEquals("the arrow: $seen", setOf(before), seen.toSet())
            assertTrue(seen.size > 20)
        }
    }

    /** In which rows below the bar something is written. */
    private fun written(): Set<Int> {
        val map = picture()
        val bar = 2 * 62
        return (bar until map.height * 8 / 10 step 2)
            .filter { y -> (0 until map.width step 2).any { x -> map[x, y].luminance() < DARK } }.toSet()
    }

    @Test
    fun `the words of two pages are never on top of each other`() {
        start()
        sees("Khukuri")
        open(Route.Track)
        sees("Find my order")
        screen.waitForIdle()
        val old = written()
        stopTheClock()
        open(Route.Licences)
        val coming = film(600) { written() }
        val new = coming.last()
        val onlyOld = old - new
        val onlyNew = new - old
        assertTrue("both have rows of their own", onlyOld.size > 10 && onlyNew.size > 10)
        fun both(rows: Set<Int>) = rows.any(onlyOld::contains) && rows.any(onlyNew::contains)
        assertFalse("forwards", coming.any(::both))
        assertTrue("the old ones don't vanish at once", coming.first().any(onlyOld::contains))
        stopTheClock()
        back()
        assertFalse("and back", film(600) { written() }.any(::both))
    }

    /** In which columns of the search field something is written. */
    private fun hint(): Set<Int> {
        val map = picture()
        return (2 * 72 until 2 * 200).filter { x -> (2 * 14 until 2 * 46).any { y -> map[x, y].luminance() < GREY } }.toSet()
    }

    @Test
    fun `the words in the search field are never there twice`() {
        shelf()
        open(Route.Categories)
        sees("All products")
        screen.waitForIdle()
        val old = hint()
        stopTheClock()
        open(Route.Products())
        val coming = film(600) { hint() }
        val new = coming.last()
        assertTrue("they are not at the same place", (old - new).isNotEmpty() && (new - old).isNotEmpty())
        coming.forEach { now -> assertFalse("$now", now.any((old - new)::contains) && now.any((new - old)::contains)) }
        screen.mainClock.autoAdvance = true
        screen.waitForIdle()
        stopTheClock()
        open(Route.Products(category = "shoes"))
        assertEquals("at the same place they stay", setOf(new), film(600) { hint() }.toSet())
    }

    @Test
    fun `back in the middle of the way turns round without a jump`() {
        val card = shelf()
        stopTheClock()
        tapShoes()
        val coming = film(130, goOn = false) { photo().width }
        assertTrue("in the middle: $coming", coming.last() > card.width * 1.2f)
        back()
        val going = film(800) { photo().width }
        val steps = (listOf(coming.last()) + going).zipWithNext { a, b -> abs(b - a) }
        // It goes back the way it came, a little faster, but never in leaps.
        assertTrue("$coming, then $going", steps.max() <= LEAP * screenWidth())
        assertEquals(card.width, going.last(), 4f)
    }

    @Test
    fun `back never leads over an empty screen, also when pictures come so late that the page below is gone`() {
        shelf()
        pages.holdMs = 200
        stopTheClock()
        tapShoes()
        film(330, goOn = false) { }
        back()
        val bar = film(800) { picture().let { it[it.width / 3, 8].luminance() } }
        assertTrue("the navy bar is always there: $bar", bar.all { it < DARK })
        screen.onNodeWithText("All products").assertExists()
    }

    @Test
    fun `a page whose card is gone glides away`() {
        start("/products")
        sees("Khukuri")
        open(Route.Search())
        until("the field") { place(field) != null }
        screen.onNode(field).performTextInput("shoes")
        until("the suggestion") { screen.onAllNodes(shoes).fetchSemanticsNodes().size == 1 }
        tapShoes()
        sees("Add to cart")
        later(500)
        val still = checkNotNull(place("Buy now"))
        stopTheClock()
        back()
        val going = film(600) { place("Buy now") }
        assertTrue("it moves a little to the right: $going", going.last().left - still.left in 10f..200f)
        assertEquals("and keeps its size", still.width, going.last().width, 1f)
        seesNot("Buy now")
        sees("All products")
    }

    @Test
    fun `two quick taps open one page`() {
        shelf()
        val pages = nav.currentBackStack.value.size
        stopTheClock()
        tapShoes()
        film(48, goOn = false) { }
        tapShoes()
        film(700) { }
        sees("Add to cart")
        assertEquals(pages + 1, nav.currentBackStack.value.size)
    }

    @Test
    fun `without animations the page is there at once`() {
        shelf()
        animations = 0f
        stopTheClock()
        tapShoes()
        val seen = film(64) { place("Buy now")?.width }
        // At the most it is built in one picture, not yet to be seen, and there in the next.
        assertTrue("$seen", seen.drop(1).distinct().size == 1)
        assertEquals("$seen", checkNotNull(place("Buy now")).width, seen.last(), 0f)
    }

    private fun event(way: Float) = BackEventCompat(way * 300, 800f, way, BackEventCompat.EDGE_LEFT)

    /** The finger is on its way, and has only just begun. */
    private fun startToPull() {
        stopTheClock()
        screen.runOnUiThread { swipe.dispatchOnBackStarted(event(0f)) }
        pull(listOf(0f, 0.01f, 0.02f))
    }

    private fun pull(ways: List<Float>): List<Float> = ways.map { way ->
        screen.runOnUiThread { swipe.dispatchOnBackProgressed(event(way)) }
        film(64, goOn = false) { photo().width }.last()
    }

    @Test
    fun `a page that is swiped back follows the finger to its card`() {
        val card = shelf()
        tapShoes()
        sees("Add to cart")
        later(600)
        val whole = photo().width
        startToPull()
        val away = pull(listOf(0.1f, 0.2f, 0.3f, 0.4f, 0.5f))
        assertEquals("smaller with every step: $away", away.sortedDescending().distinct(), away)
        assertTrue("$away", away.first() < whole && away.last() > card.width)
        val again = pull(listOf(0.3f, 0.1f))
        assertEquals("and larger again: $again", listOf(away[2], away[0]), again)
        // Held, and then not swiped away after all.
        screen.runOnUiThread { swipe.dispatchOnBackCancelled() }
        film(600) { }
        sees("Add to cart")
        assertEquals(whole, photo().width, 0f)
        // This time the finger lets go on the way.
        startToPull()
        val held = pull(listOf(0.1f, 0.3f)).last()
        screen.runOnUiThread { swipe.onBackPressed() }
        val going = film(700) { photo().width }
        assertTrue("goes on from there: $held, $going", going.first() <= held + 1f && going.first() > card.width)
        onlyGrows("the way to the card", going.map { -it })
        assertEquals(card.width, going.last(), 4f)
        screen.onNodeWithText("All products").assertExists()
    }

    private companion object {
        const val DARK = 0.35f
        const val GREY = 0.8f
        const val LEAP = 1f / 6
    }
}
