package com.cartmandu.shop.ui

import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import com.cartmandu.shop.data.Address
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** The search, and the steps of the checkout. How other pages change places: GrowTest. */
class SlideTest : FilmTest() {
    private fun left(words: String) =
        screen.onAllNodesWithText(words).fetchSemanticsNodes().firstOrNull()?.positionInRoot?.x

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
}
