package com.cartmandu.shop.ui

import android.content.Context
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasScrollToIndexAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTextInput
import androidx.core.net.toUri
import androidx.navigation.NavHostController
import androidx.navigation.compose.rememberNavController
import androidx.test.core.app.ApplicationProvider
import com.cartmandu.shop.FakeShop
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.ShopContainer
import com.cartmandu.shop.rules.Language
import com.cartmandu.shop.ui.theme.ShopTheme
import mockwebserver3.MockResponse
import okhttp3.OkHttpClient
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** The whole app in front of a small shop: what a buyer taps, and what is on the screen then. */
@RunWith(RobolectricTestRunner::class)
@Config(qualifiers = "w412dp-h915dp-xhdpi")
class AppTest {
    @get:Rule
    val screen = createComposeRule()
    private val fake = FakeShop()
    private lateinit var shop: ShopContainer
    private lateinit var nav: NavHostController

    @Before
    fun open() {
        fake.server.start()
        val context = ApplicationProvider.getApplicationContext<Context>()
        shop = ShopContainer(context, fake.server.url("/").toString().trimEnd('/'), OkHttpClient())
    }

    @After
    fun close() = fake.server.close()

    private fun start(link: String? = null) {
        screen.setContent {
            val language = shop.prefs.language
            CompositionLocalProvider(LocalShop provides shop) {
                ShopTheme(remember(language) { shop.texts(language) }) {
                    nav = rememberNavController()
                    AppFrame(nav)
                }
            }
        }
        if (link != null) screen.runOnIdle { openLink(nav, "${shop.api.shop}$link".toUri()) }
    }

    private fun sees(text: String) {
        screen.waitUntil("\"$text\" on the screen", WAIT_MS) {
            screen.onAllNodesWithText(text, substring = true).fetchSemanticsNodes().isNotEmpty()
        }
    }

    private fun tap(text: String) {
        sees(text)
        screen.onAllNodesWithText(text).onFirst().performClick()
    }

    private fun scrollTo(text: String) {
        screen.onAllNodes(hasScrollToIndexAction()).onFirst().performScrollToNode(hasText(text, substring = true))
    }

    @Test
    fun `home shows products with the price at the door`() {
        start()
        sees("Khukuri")
        sees("Rs. 3,830")
        sees("with delivery")
    }

    @Test
    fun `from the categories to a list to a product and back`() {
        start()
        tap("Categories")
        tap("Men's Footwear")
        tap("Goldstar 032 Shoes")
        sees("Buy on the website")
        screen.onNodeWithContentDescription("Back").performClick()
        sees("Khukuri")
        assertTrue(fake.asked.any { it.startsWith("/products?") && "category=mens-footwear" in it })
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

    private companion object {
        const val WAIT_MS = 8_000L
    }
}
