package com.cartmandu.shop.ui

import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performTextInput
import androidx.core.net.toUri
import androidx.navigation.NavDestination.Companion.hasRoute
import com.cartmandu.shop.rules.Language
import mockwebserver3.MockResponse
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.robolectric.annotation.Config

class AppTest : ScreenTest() {
    @Test
    fun `a card says which delivery is in its price, and promises no cash that it can't know about`() {
        fake.shelf = listOf(fake.khukuri, fake.shoes.copy(codAvailable = false))
        start("/products")
        sees("Khukuri")
        sees("Rs. 3,830")
        sees("with local delivery")
        sees("2 sellers · No cash on delivery")
        assertEquals("only the shoes are never sold for cash", listOf(false, true), texts("2 sellers").map { "cash" in it })
        assertEquals(emptyList<String>(), texts("Cash on delivery"))
    }

    @Test
    fun `from the categories to a list to a product and back`() {
        start()
        tap("Categories")
        tap("Men's Fashion")
        tap("Men's Footwear")
        tap("Goldstar 032 Shoes")
        sees("Add to cart")
        screen.onNodeWithContentDescription("Back").performClick()
        sees("Khukuri")
        assertTrue(fake.asked.any { it.startsWith("/products?") && "category=mens-footwear" in it })
    }

    @Test
    fun `Home leads home from a tab that a link opened, and that tab keeps its place`() {
        start("/categories")
        tap("Men's Fashion")
        sees("Men's Footwear")
        tap("Home")
        seesNot("Men's Footwear")
        sees("Khukuri")
        tap("Categories")
        sees("Men's Footwear")
        tap("Home")
        seesNot("Men's Footwear")
    }

    @Test
    fun `Home leads home from the orders that a link opened`() {
        start("/orders")
        until("the orders") { nav.currentDestination?.hasRoute<Route.Orders>() == true }
        tap("Home")
        sees("Popular right now")
        assertTrue(nav.currentDestination?.hasRoute<Route.Home>() == true)
    }

    @Test
    fun `a search offers suggestions, and its results take its place`() {
        start()
        sees("Khukuri")
        screen.onNode(hasContentDescription("Search Cartmandu", substring = true)).performClick()
        screen.onNode(hasSetTextAction()).performTextInput("shoe")
        sees("Goldstar 032 Shoes")
        screen.onNode(hasSetTextAction()).performImeAction()
        sees("Results for “shoe”")
        assertEquals(listOf("shoe"), shop.prefs.searches)
        screen.onNodeWithContentDescription("Back").performClick()
        sees("Popular right now")
    }

    @Test
    fun `nobody chooses a size for the buyer, and the price follows the choice`() {
        start("/products/goldstar-032")
        sees("Choose a size first")
        sees("From")
        screen.onNodeWithContentDescription("43", substring = true).assertIsNotEnabled()
        tap("42")
        sees("Rs. 1,900")
        screen.onNodeWithText("42").assertIsSelected()
        assertEquals(0, screen.onAllNodesWithText("Choose a size first").fetchSemanticsNodes().size)
    }

    @Test
    fun `the chosen district sets the delivery fee, also on the next product`() {
        start("/products/goldstar-032?variant=v-41")
        sees("Rs. 1,690")
        scrollTo("Deliver to")
        tap("Choose district")
        tap("Lalitpur")
        scrollTo("Rs. 1,640")
        assertEquals("Lalitpur", shop.prefs.district)
    }

    @Test
    fun `a link opens its page in the running app, and Back leads home`() {
        start()
        sees("Khukuri")
        screen.runOnIdle { openLink(nav, "${shop.api.shop}/c/mens-footwear".toUri()) }
        sees("Men's Footwear")
        sees("Filters")
        screen.onNodeWithContentDescription("Back").performClick()
        sees("Popular right now")
    }

    @Test
    fun `everything turns Nepali with one tap`() {
        start()
        tap("Account")
        tap("नेपाली")
        assertEquals(Language.NE, shop.prefs.language)
        tap("गृहपृष्ठ")
        sees("खुकुरी")
        sees("रु. ३,८३०")
    }

    @Test
    fun `without an answer the page says so, and a second try brings the products`() {
        fake.instead["/products"] = { MockResponse(code = 503) }
        start("/products")
        sees("Try again")
        fake.instead.clear()
        tap("Try again")
        sees("Goldstar 032 Shoes")
    }

    @Test
    fun `a second try brings the whole product page, not only its top`() {
        fake.instead["/"] = { MockResponse(code = 503) }
        start("/products/goldstar-032")
        sees("Try again")
        fake.instead.clear()
        tap("Try again")
        sees("Goldstar 032 Shoes")
        scrollTo("No reviews yet")
        scrollTo("You may also like")
    }

    @Test
    @Config(qualifiers = "w915dp-h412dp-land-xhdpi")
    fun `held sideways the photo leaves room for the price`() {
        start("/products/goldstar-032")
        sees("From")
        screen.onNodeWithText("From").assertIsDisplayed()
    }

    @Test
    fun `a product that is gone leads to the others`() {
        start("/products/no-such-thing")
        sees("Back to all products")
    }

    @Test
    fun `every button and picture button has a name for the screen reader`() {
        start("/products/goldstar-032")
        sees("Goldstar 032 Shoes")
        val nameless = SemanticsMatcher("a button without a name") { node ->
            node.config.getOrNull(SemanticsProperties.Role) != null &&
                node.config.getOrNull(SemanticsProperties.Text).isNullOrEmpty() &&
                node.config.getOrNull(SemanticsProperties.ContentDescription).isNullOrEmpty()
        }
        assertEquals(0, screen.onAllNodes(nameless).fetchSemanticsNodes().size)
    }
}
