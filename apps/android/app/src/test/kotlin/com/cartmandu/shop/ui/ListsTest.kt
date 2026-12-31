package com.cartmandu.shop.ui

import androidx.compose.ui.test.assertHasNoClickAction
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.click
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import com.cartmandu.shop.data.Category
import com.cartmandu.shop.rules.Language
import mockwebserver3.MockResponse
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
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
        tap("Men's Fashion")
        tap("Men's Footwear")
        scrollTo(LAST)
        tap("Account")
        seesNot(LAST)
        tap("Categories")
        sees(LAST)
        screen.onNodeWithText(LAST).assertIsDisplayed()
    }

    @Test
    fun `and when the internet was away for a moment`() {
        fake.pageSize = 10
        start("/products")
        scrollTo(LAST)
        cutOffUntil("the strip") { texts("You're offline").isNotEmpty() }
        fake.instead.clear()
        fake.asked.clear()
        screen.runOnIdle { shop.net.back() }
        until("the start of the list again") { fake.asked.any { it.startsWith("/products?") } }
        later(300)
        screen.onNodeWithText(LAST).assertIsDisplayed()
    }

    @Test
    fun `the end that did not load comes by itself when the internet is back`() {
        withoutItsEnd()
        cutOffUntil("the strip") { texts("You're offline").isNotEmpty() }
        fake.instead.clear()
        fake.onlyFirstPages = false
        screen.runOnIdle { shop.net.back() }
        scrollTo(LAST)
    }

    @Test
    fun `and when another order is chosen`() {
        withoutItsEnd()
        fake.onlyFirstPages = false
        tap("Newest")
        tap("Price: low to high")
        scrollTo(LAST)
    }

    private fun withoutItsEnd() {
        fake.pageSize = 10
        fake.onlyFirstPages = true
        start("/products")
        scrollTo("Try again")
    }

    /** Its price has just changed: one of the lists is from before, the other from now. */
    @Test
    fun `an offer that is in both lists of deals is shown once`() {
        start("/deals")
        sees("Khukuri")
        later(300)
        assertEquals(1, texts("Khukuri").size)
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
    fun `children's clothes are found by age`() {
        fake.ages = listOf("6-9 months", "2-3 years")
        start("/products")
        tap("Filters")
        sees("Children's clothes, by age")
        tap("2-3 years")
        tap("Show results")
        until("the age asked for") { fake.asked.any { "size=2-3" in it } }
    }

    @Test
    fun `an age is Nepali in the Nepali shop, and is asked for by its stored name`() {
        fake.ages = listOf("1-2 years")
        shop.prefs.language = Language.NE
        start("/products")
        tap("फिल्टर")
        tap("१–२ वर्ष")
        tap("नतिजा हेर्नुहोस्")
        until("the age asked for") { fake.asked.any { "size=1-2" in it } }
    }

    @Test
    fun `where more parts of a category are hidden, an arrow leads to them`() {
        val parts = listOf("Girls' Clothes", "Boys' Clothes", "Baby Clothes", "Footwear")
        fake.categories = listOf(
            Category("kids-fashion", "Kids' Fashion", children = parts.map { Category("kids-${it.first()}${it.length}", it) }),
        )
        start("/products?category=kids-fashion")
        until("an arrow") { screen.onAllNodesWithTag("more").fetchSemanticsNodes().isNotEmpty() }
        assertTrue(screen.onAllNodesWithTag("back").fetchSemanticsNodes().isEmpty())
        screen.onNodeWithTag("more").assertHasNoClickAction() // TalkBack doesn't stop there
        repeat(3) {
            if (screen.onAllNodesWithTag("more").fetchSemanticsNodes().isNotEmpty()) {
                screen.onNodeWithTag("more").performTouchInput { click() }
                screen.waitForIdle()
            }
        }
        screen.onNodeWithText("Footwear").assertIsDisplayed()
        assertTrue(screen.onAllNodesWithTag("more").fetchSemanticsNodes().isEmpty())
        assertTrue(screen.onAllNodesWithTag("back").fetchSemanticsNodes().isNotEmpty())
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
