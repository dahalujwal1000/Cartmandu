package com.cartmandu.shop.ui

import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.text.TextLayoutResult
import com.cartmandu.shop.data.Address
import com.cartmandu.shop.data.CartItem
import com.cartmandu.shop.data.SavedItem
import com.cartmandu.shop.order
import com.cartmandu.shop.question
import com.cartmandu.shop.review
import com.cartmandu.shop.rules.Language
import com.cartmandu.shop.rules.OrderStatus
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

private const val LARGEST = 2f

/** With the largest text that a phone can be set to, on a narrow phone, no word is broken in the middle and
 *  no title is cut off. Drawn with the real letters, and so high that all of a page is there. */
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "w320dp-h6000dp-xhdpi")
class WholeWordsTest : ScreenTest() {
    /** "Home: Wom|en", "Orders: Your ord..." */
    private val broken = LinkedHashSet<String>()

    @Before
    fun largest() = RuntimeEnvironment.setFontScale(LARGEST)

    @Test
    fun `in English`() = everyPage(Language.EN)

    @Test
    fun `in Nepali`() = everyPage(Language.NE)

    private fun everyPage(language: Language) {
        shop.prefs.language = language
        fill()
        start()
        read("Home")
        val open = listOf(
            Route.Search(), Route.Categories, Route.Products(), Route.Product(SHOES), Route.Deals,
            Route.Seller("asha-store"), Route.Cart, Route.Checkout(), Route.Thanks("CM-001001", listOf("CM-001001-1")),
            Route.Track, Route.About, Route.Account, Route.SignIn(),
        )
        open.forEach(::visit)
        signedIn()
        val own = listOf(
            Route.Account, Route.Orders, Route.Details, Route.Password, Route.NewsSettings, Route.News, Route.Talks,
            Route.Wishlist, Route.Addresses, Route.AddressEdit(), Route.Questions(SHOES), Route.Review(SHOES, "Goldstar 032 Shoes"),
            Route.NewTalk("Asha Store", seller = "asha"),
        )
        (own + fake.till.placed.all.map { Route.Order(it.id) } + Route.Checkout()).forEach(::visit)
        val t = shop.texts(language)
        tap(t("checkout.continue"))
        later(250)
        read("Checkout, the second step")
        visit(Route.Products())
        tap(t("catalog.filters"))
        later(500)
        read("Filters")
        assertEquals("", broken.joinToString("\n"))
    }

    private fun fill() {
        listOf(OrderStatus.PLACED, OrderStatus.AT_DOOR, OrderStatus.DELIVERED).forEachIndexed { i, status ->
            fake.till.placed.all += order("${101 + i}", status)
        }
        fake.questions.all += question("q-1", "Is it good?")
        fake.reviews.all += review("r-1", 4, "Light and warm.")
        fake.till.items = listOf(
            CartItem(
                "line-1", "o-k", SHOES, "Goldstar 032 Shoes", "गोल्डस्टार जुत्ता", variantAttributes = emptyMap(),
                unitPricePaisa = 1_250_000, quantity = 2, lineTotalPaisa = 2_500_000, maxQuantity = 5, codAvailable = true,
            ),
        )
        fake.till.saved = listOf(
            SavedItem("saved-1", SHOES, "Goldstar 032 Shoes", "गोल्डस्टार जुत्ता", null, emptyMap(), 1_250_000, 1, available = true),
        )
        fake.till.addresses += Address(
            "home", "Asha Rai", "9812345678", "Bagmati", "Kathmandu", "Kathmandu Metropolitan City", 4, "Baluwatar", "Blue gate",
            true, emptyList(),
        )
    }

    private fun visit(page: Route) {
        screen.runOnIdle { nav.navigate(page) }
        later(250)
        read(page.toString())
    }

    private fun read(page: String) {
        screen.waitForIdle()
        val written = SemanticsMatcher("written") { SemanticsActions.GetTextLayoutResult in it.config }
        for (node in screen.onAllNodes(written, useUnmergedTree = true).fetchSemanticsNodes()) {
            val drawn = mutableListOf<TextLayoutResult>()
            assertTrue(checkNotNull(node.config[SemanticsActions.GetTextLayoutResult].action)(drawn))
            broken += drawn.flatMap(::breaks).map { "$page: $it" }
            if (SemanticsProperties.Heading in node.config) {
                broken += drawn.filter { it.isLineEllipsized(it.lineCount - 1) }.map { "$page: ${it.layoutInput.text}..." }
            }
        }
    }

    /** Lines that end between two letters or in a number. */
    private fun breaks(text: TextLayoutResult): List<String> {
        val words = text.layoutInput.text.text
        return (0 until text.lineCount - 1).map(text::getLineEnd)
            .filter { (words[it - 1].isPart() || words[it - 1] == ',') && words[it].isPart() }
            .map { words.take(it).takeLast(15) + "|" + words.drop(it).take(15) }
    }

    /** The signs over, under and after a Nepali letter belong to it. */
    private fun Char.isPart() = isLetterOrDigit() || category in SIGNS

    private companion object {
        const val SHOES = "goldstar-032"
        val SIGNS = setOf(CharCategory.NON_SPACING_MARK, CharCategory.COMBINING_SPACING_MARK)
    }
}
