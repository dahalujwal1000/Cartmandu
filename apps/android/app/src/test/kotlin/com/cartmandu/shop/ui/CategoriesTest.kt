package com.cartmandu.shop.ui

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasScrollToIndexAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import com.cartmandu.shop.data.Category
import com.cartmandu.shop.data.DealPage
import com.cartmandu.shop.data.ProductPage
import com.cartmandu.shop.json
import com.cartmandu.shop.refusal
import com.cartmandu.shop.rules.Language
import mockwebserver3.MockResponse
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.robolectric.annotation.Config

private val TAB = SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Tab)

/** All categories on one page: the rail on the left, and what is in the chosen one on the right. */
class CategoriesTest : ScreenTest() {
    @Before
    fun aShopThatCounts() {
        fake.categories = listOf(
            Category("electronic-devices", "Electronic Devices", "इलेक्ट्रोनिक उपकरण", emptyList(), 16),
            Category(
                "health-beauty", "Health & Beauty", "स्वास्थ्य र सौन्दर्य",
                listOf(
                    Category("health-beauty-hair-bath", "Hair & Bath", productCount = 11),
                    Category("health-beauty-skin-care", "Skin Care", productCount = 21),
                    Category("health-beauty-oral-care", "Oral Care", productCount = 1),
                ),
                33,
            ),
            Category("nepali-handicrafts", "Nepali Handicrafts", "नेपाली हस्तकला", emptyList(), 11),
        )
    }

    /** The words of the rail, from top to bottom. The tabs at the bottom of the app are tabs too. */
    private fun rail() = screen.onAllNodes(TAB).fetchSemanticsNodes()
        .filter { it.boundsInRoot.left == 0f && it.boundsInRoot.top < screen.activity.window.decorView.height * 0.8 }
        .map { it.config[SemanticsProperties.Text].joinToString(" ") }

    private fun chosen(name: String) = screen.onNode(TAB and hasText(name)).assertIsSelected()

    private fun asked(path: String, vararg parts: String) =
        fake.asked.filter { it.startsWith(path) && parts.all { part -> part in it.split('?', '&') } }

    private fun open(entry: String) {
        start("/categories")
        tap(entry)
    }

    private fun back() = screen.onNodeWithContentDescription("Back").performClick()

    @Test
    fun `deals and Nepali handicrafts come first, everything comes last`() {
        start("/categories")
        sees("Nepali Handicrafts")
        assertEquals(listOf("Deals", "Nepali Handicrafts", "Devices", "Health & Beauty", "All products"), rail())
        chosen("Nepali Handicrafts")
        sees("See all 11")
        sees("New in Nepali Handicrafts")
    }

    @Test
    fun `children's clothes lead to toys, but not to a hidden category`() {
        val kids = Category("kids-fashion", "Kids' Fashion")
        fake.categories = listOf(kids, Category("babies-toys", "Babies & Toys"))
        open("Kids' Fashion")
        tap("See also: Babies & Toys")
        until("the products of the other category") { asked("/products", "category=babies-toys", "sort=newest").isNotEmpty() }
    }

    @Test
    fun `there is no way to a category that an admin has hidden`() {
        fake.categories = listOf(Category("kids-fashion", "Kids' Fashion"), Category("health-beauty", "Health & Beauty"))
        open("Kids' Fashion")
        sees("New in Kids' Fashion")
        seesNot("See also: Babies & Toys")
    }

    @Test
    fun `the parts of a category say how much is in them, the fullest first`() {
        open("Health & Beauty")
        chosen("Health & Beauty")
        sees("See all 33")
        assertEquals(listOf("Skin Care 21 items", "Hair & Bath 11 items", "Oral Care 1 item"), texts(" item"))
        tap("Skin Care")
        until("its products") { asked("/products?", "category=health-beauty-skin-care").isNotEmpty() }
        back()
        chosen("Health & Beauty")
        tap("See all 33")
        until("all of it") { asked("/products?", "category=health-beauty", "limit=24").isNotEmpty() }
    }

    private fun railWidth(): Float {
        start("/categories")
        sees("Nepali Handicrafts")
        val entry = screen.onNode(TAB and hasText("Nepali Handicrafts")).fetchSemanticsNode()
        return with(screen.density) { entry.size.width.toDp().value }
    }

    @Test
    @Config(qualifiers = "w360dp-h740dp")
    fun `the rail takes a quarter of a phone`() = assertEquals(90f, railWidth(), 1f)

    @Test
    @Config(qualifiers = "w800dp-h1280dp")
    fun `and on a tablet no more than its words need`() = assertEquals(136f, railWidth(), 1f)

    @Test
    fun `in Nepali too`() {
        shop.prefs.language = Language.NE
        open("स्वास्थ्य र सौन्दर्य")
        sees("छालाको स्याहार")
        sees("२१")
        assertTrue("${rail()}", "उपकरण" in rail())
    }

    @Test
    fun `a shop that does not count yet shows its own order and no numbers`() {
        fake.categories = fake.categories.map { main ->
            main.copy(productCount = null, children = main.children.map { it.copy(productCount = null) })
        }
        open("Health & Beauty")
        sees("Skin Care")
        assertEquals(emptyList<String>(), texts(" item"))
        assertEquals(listOf("See all"), texts("See all"))
        assertTrue(screen.onNode(hasText("Hair & Bath")).fetchSemanticsNode().boundsInRoot.left < left("Skin Care"))
    }

    private fun left(name: String) = screen.onNode(hasText(name)).fetchSemanticsNode().boundsInRoot.left

    @Test
    fun `under the parts are the four newest products, and a tap opens one`() {
        open("Health & Beauty")
        sees("New in Health & Beauty")
        until("the newest") { asked("/products?", "category=health-beauty", "sort=newest", "limit=4").size == 1 }
        sees("with local delivery")
        sees("Rs. 3,830")
        tap("Khukuri")
        until("the product") { asked("/products/khukuri").isNotEmpty() }
    }

    @Test
    fun `what was loaded once is there at once`() {
        open("Health & Beauty")
        sees("Khukuri")
        tap("Devices")
        sees("New in Electronic Devices")
        sees("Khukuri")
        fake.hold("/products")
        tap("Health & Beauty")
        screen.waitForIdle()
        assertTrue(texts("Khukuri").isNotEmpty())
        assertEquals(1, asked("/products?", "category=health-beauty").size)
    }

    @Test
    fun `the parts stay when the newest products do not load, and they come when it works again`() {
        fake.instead["/products"] = { refusal(500, "server_error") }
        open("Health & Beauty")
        sees("Skin Care")
        seesNot("New in Health & Beauty")
        fake.instead.clear()
        tap("Devices")
        tap("Health & Beauty")
        sees("New in Health & Beauty")
        sees("Khukuri")
    }

    @Test
    fun `a category without products has nothing new`() {
        fake.instead["/products"] = { json(ProductPage(emptyList())) }
        open("Health & Beauty")
        sees("Skin Care")
        seesNot("New in Health & Beauty")
    }

    @Test
    fun `deals are shown beside the rail, with the price of the deal`() {
        open("Deals")
        chosen("Deals")
        sees("Khukuri")
        sees("Rs. 3,830")
        sees("Save Rs. 700")
        tap("See all")
        until("the page of the deals") { asked("/deals", "limit=24").isNotEmpty() }
        back()
        tap("Khukuri")
        until("the product") { asked("/products/khukuri").isNotEmpty() }
    }

    @Test
    fun `without deals it says so`() {
        fake.instead["/deals"] = { json(DealPage(emptyList())) }
        open("Deals")
        sees(shop.texts(Language.EN)("deals.empty"))
    }

    @Test
    fun `deals that did not load can be tried again`() {
        fake.instead["/deals"] = { MockResponse(code = 503) }
        open("Deals")
        sees("Try again")
        fake.instead.clear()
        tap("Try again")
        sees("Khukuri")
    }

    @Test
    fun `everything is one tap away`() {
        open("All products")
        sees("Khukuri")
        until("the newest of all") { asked("/products?", "sort=newest", "limit=8").any { "category=" !in it } }
        tap("See all")
        until("the whole list") { asked("/products?", "limit=24").isNotEmpty() }
    }

    @Test
    fun `the chosen category is still chosen after Android closed the app`() {
        open("Health & Beauty")
        sees("Skin Care")
        closedByAndroid()
        sees("Skin Care")
        chosen("Health & Beauty")
    }

    /** Scrolls the right side to its end, and says how high up [last] is then. */
    private fun atTheEnd(last: String): Float {
        val right = screen.onAllNodes(hasScrollToIndexAction())[1]
        until("\"$last\" on the right") { runCatching { right.performScrollToNode(hasText(last)) }.isSuccess }
        return top(last)
    }

    private fun top(name: String) = screen.onNode(hasText(name, substring = true)).fetchSemanticsNode().boundsInRoot.top

    private fun manyThings() {
        fake.shelf = List(8) { fake.summary("thing-$it", "Thing $it", "चिज $it", 100_000L + it) }
    }

    @Test
    fun `the products are where they were after Android closed the app`() {
        manyThings()
        open("All products")
        val before = atTheEnd("Thing 7")
        fake.sleep()
        closedByAndroid()
        sees("Thing 7")
        assertEquals(before, top("Thing 7"), 1f)
    }

    @Test
    fun `so are the parts of a category and what is new in it`() {
        manyThings()
        val parts = List(20) { Category("part-$it", "Part $it", productCount = 40 - it) }
        fake.categories = fake.categories.map { if (it.slug == "health-beauty") it.copy(children = parts) else it }
        open("Health & Beauty")
        val before = atTheEnd("Thing 3")
        fake.sleep()
        closedByAndroid()
        sees("Thing 3")
        assertEquals(before, top("Thing 3"), 1f)
        tap("Devices")
        sees("See all 16")
    }

    @Test
    fun `without internet the page is there as it was`() {
        open("Health & Beauty")
        sees("Khukuri")
        cutOff()
        openShop()
        open("Health & Beauty")
        sees("Skin Care")
        sees("Khukuri")
    }
}
