package com.cartmandu.shop.ui

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.data.Category
import com.cartmandu.shop.data.SaleEvent
import com.cartmandu.shop.json
import java.time.Instant
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

private const val RECENT = "Recently viewed"
private const val SWITCH = "नेपालीमा बदल्नुहोस्"

class HomeTest : ScreenTest() {
    /** A sale that ends in [seconds]. */
    private fun sale(seconds: Long) {
        val now = Instant.now()
        val event = SaleEvent("winter", "Winter Sale", "हिउँदे सेल", "${now.minusSeconds(60)}", "${now.plusSeconds(seconds)}", "running")
        fake.instead["/sales/current"] = { json(listOf(event)) }
    }

    private fun clock() = texts("Ends in").single().substringBefore(" Winter")

    @Test
    fun `home remembers what was looked at, the newest first`() {
        start("/products/goldstar-032")
        sees("Best offer from") // the button stands there before the product has come
        screen.onNodeWithContentDescription("Back").performClick()
        scrollTo(RECENT)
        scrollTo("Goldstar 032 Shoes")
        // Also without internet, and after the app was closed: it is kept on the phone.
        openShop()
        scrollTo(RECENT)
        screen.runOnIdle { shop.prefs.forgetPerson() }
        seesNot(RECENT)
    }

    @Test
    fun `a new buyer sees no empty row`() {
        start()
        sees("Khukuri")
        seesNot(RECENT)
    }

    @Test
    fun `women, men and children have tiles that lead to their categories`() {
        fake.categories = listOf(
            Category("kids-fashion", "Kids' Fashion", "बालबालिका फेसन"),
            Category("mens-fashion", "Men's Fashion", "पुरुष फेसन"),
            Category("womens-fashion", "Women's Fashion", "महिला फेसन"),
        )
        start()
        scrollTo("Kids")
        sees("Women")
        sees("Men")
        tap("Kids")
        until("the products for children") { fake.asked.any { it.startsWith("/products?") && "category=kids-fashion" in it } }
    }

    @Test
    fun `a category that an admin has hidden has no tile`() {
        fake.categories = listOf(Category("mens-fashion", "Men's Fashion", "पुरुष फेसन"))
        start()
        scrollTo("Men")
        seesNot("Women")
        seesNot("Kids")
        val men = screen.onNodeWithContentDescription("Men · Men's Fashion").getUnclippedBoundsInRoot()
        assertTrue("it keeps its third of the row", men.right - men.left < 140.dp)
    }

    @Test
    fun `the clock of a sale runs`() {
        sale(seconds = 2 * 3600)
        start()
        sees("Ends in 01h 59m")
        val before = clock()
        later(1_100)
        assertNotEquals(before, clock())
    }

    @Test
    fun `without animations the clock shows no seconds`() {
        animations = 0f
        sale(seconds = 26 * 3600)
        start()
        sees("Ends in")
        assertEquals("Ends in 1d 01h 59m", clock())
    }

    @Test
    fun `a sale that is over goes`() {
        sale(seconds = 2)
        start()
        sees("Winter Sale")
        fake.instead["/sales/current"] = { json(emptyList<SaleEvent>()) }
        seesNot("Winter Sale")
        screen.onNodeWithText("Gifts from Nepal").assertIsDisplayed()
    }

    @Test
    fun `the language is changed on the home page or in the account, not on every page`() {
        start()
        sees("Khukuri")
        fun switches() = screen.onAllNodesWithContentDescription(SWITCH).fetchSemanticsNodes().size
        assertEquals(1, switches())
        follow("/products")
        sees("Filters")
        until("no language button") { switches() == 0 }
    }
}
