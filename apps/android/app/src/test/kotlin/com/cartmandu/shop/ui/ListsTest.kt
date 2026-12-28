package com.cartmandu.shop.ui

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import mockwebserver3.MockResponse
import org.junit.Before
import org.junit.Test

private const val LAST = "Goldstar 032 Shoes"

/** Lists of products, longer than the screen. */
class ListsTest : ScreenTest() {
    @Before
    fun aFullShelf() {
        fake.shelf = List(30) { fake.summary("thing-$it", "Thing $it", "चिज $it", 100_000L + it) } + fake.shoes
    }

    private fun back() = screen.onNodeWithContentDescription("Back").performClick()

    @Test
    fun `a list keeps its place when the buyer comes back from a product`() {
        start("/c/mens-footwear")
        scrollTo(LAST)
        tap(LAST)
        sees("Add to cart")
        back()
        seesNot("Add to cart")
        screen.onNodeWithText(LAST).assertIsDisplayed()
    }

    @Test
    fun `and when they come back from another tab`() {
        start()
        tap("Categories")
        tap("Men's Footwear")
        scrollTo(LAST)
        tap("Account")
        seesNot(LAST)
        tap("Categories")
        sees(LAST)
        screen.onNodeWithText(LAST).assertIsDisplayed()
    }

    @Test
    fun `with another order the old list stays until the new one is here`() {
        start("/products")
        sees("Thing 1")
        val answer = fake.hold("/products")
        tap("Newest")
        tap("Price: low to high")
        later(300)
        sees("Thing 1")
        fake.shelf = listOf(fake.khukuri)
        answer.countDown()
        sees("Khukuri")
        seesNot("Thing 1")
    }

    @Test
    fun `an old list doesn't stay under a new order when nothing comes`() {
        start("/products")
        sees("Thing 1")
        fake.instead["/products"] = { MockResponse(code = 503) }
        tap("Newest")
        tap("Price: low to high")
        sees("Try again")
        seesNot("Thing 1")
    }

    @Test
    fun `filters and order stay in sight while the list scrolls`() {
        start("/products")
        sees("Thing 1")
        scrollTo(LAST)
        screen.onNodeWithText("Filters").assertIsDisplayed()
        screen.onNodeWithText("Newest").assertIsDisplayed()
    }

    @Test
    fun `a long list has a button back to its top`() {
        start("/products")
        sees("Thing 1")
        screen.onNodeWithContentDescription("Back to the top").assertDoesNotExist()
        scrollTo(LAST)
        screen.onNodeWithContentDescription("Back to the top").performClick()
        sees("Thing 0")
        screen.onNodeWithText("Thing 0").assertIsDisplayed()
        until("the button gone") {
            screen.onAllNodesWithContentDescription("Back to the top").fetchSemanticsNodes().isEmpty()
        }
    }

    @Test
    fun `a list can be ordered by the discount, and leave out the small ones`() {
        start("/products")
        tap("Newest")
        tap("Biggest discount")
        until("the order asked for") { fake.asked.any { "sort=discount" in it } }
        tap("Filters")
        tap("20% or more")
        tap("Show results")
        until("the filter asked for") { fake.asked.any { "min_discount=20" in it && "sort=discount" in it } }
        tap("Filters (1)")
        tap("20% or more") // a second tap takes it off again
        tap("Show results")
        sees("Filters")
        seesNot("Filters (1)")
    }
}
