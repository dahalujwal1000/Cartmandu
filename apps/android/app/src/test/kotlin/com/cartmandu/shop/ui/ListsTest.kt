package com.cartmandu.shop.ui

import androidx.compose.ui.test.assertIsDisplayed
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
}
