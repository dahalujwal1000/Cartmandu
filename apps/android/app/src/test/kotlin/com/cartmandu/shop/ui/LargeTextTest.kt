package com.cartmandu.shop.ui

import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.rules.Language
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

private const val LARGEST = 2f

/** Who sets the phone to large text still has to read the bars, also on a narrow phone. Drawn with
 *  the real letters; in the other tests each is one pixel wide. */
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "w360dp-h740dp-xhdpi")
class LargeTextTest : ScreenTest() {
    @Before
    fun largest() = RuntimeEnvironment.setFontScale(LARGEST)

    private fun height(button: String) = screen.onNodeWithText(button).fetchSemanticsNode().size.height

    @Test
    fun `buttons that stand side by side are equally high`() {
        start("/products/goldstar-032")
        sees("Add to cart")
        assertEquals(height("Add to cart"), height("Buy now"))
        screen.runOnIdle { nav.navigate(Route.SignIn()) }
        sees("Mobile number")
        assertEquals(height("Mobile number"), height("Email"))
    }

    @Test
    fun `the promise gets the whole line instead of a narrow column`() {
        start()
        val promise = "Sellers are paid after you confirm delivery."
        sees(promise)
        val drawn = mutableListOf<TextLayoutResult>()
        val node = screen.onNodeWithText(promise, useUnmergedTree = true).fetchSemanticsNode()
        assertTrue(checkNotNull(node.config[SemanticsActions.GetTextLayoutResult].action)(drawn))
        assertTrue("${drawn.single().lineCount} lines", drawn.single().lineCount <= 3)
    }

    @Test
    fun `the number on the cart leaves the cart to be seen`() {
        fun number() = screen.onNode(hasContentDescription("(1 item)"), useUnmergedTree = true).fetchSemanticsNode()
        start("/products/goldstar-032?variant=v-41")
        tap("Add to cart")
        until("one in the cart") { shop.cart.count == 1 }
        val onPage = number().size.height
        screen.onNodeWithContentDescription("Back").performClick()
        sees("Orders")
        val onTab = number().size.height
        val picture = with(screen.density) { 23.dp.roundToPx() } // the smaller of the two carts
        assertTrue("$onPage and $onTab of $picture px", maxOf(onPage, onTab) < picture)
    }

    /** The words that don't fit where they stand: cut off, or broken in the middle. */
    private fun squeezed(words: List<String>): List<String> {
        val shown = SemanticsMatcher("one of $words") { node ->
            node.config.getOrElseNullable(SemanticsProperties.Text) { null }?.any { it.text in words } == true
        }
        val nodes = screen.onAllNodes(shown, useUnmergedTree = true).fetchSemanticsNodes()
        assertEquals("all are there", words.toSet(), nodes.flatMap { n -> n.config[SemanticsProperties.Text].map { it.text } }.toSet())
        return nodes.flatMap { node ->
            val drawn = mutableListOf<TextLayoutResult>()
            assertTrue(checkNotNull(node.config[SemanticsActions.GetTextLayoutResult].action)(drawn))
            drawn.filter { it.lineCount > 1 || it.isLineEllipsized(0) || it.multiParagraph.height > it.size.height }
                .map { it.layoutInput.text.text }
        }
    }

    @Test
    fun `the tabs and the language button stay whole in English`() {
        start()
        sees("Orders")
        assertEquals(emptyList<String>(), squeezed(listOf("EN", "Categories", "Cart", "Orders", "Account")))
    }

    @Test
    fun `and in Nepali`() {
        shop.prefs.language = Language.NE
        start()
        val t = shop.texts(Language.NE)
        sees(t("nav.orders"))
        assertEquals(emptyList<String>(), squeezed(listOf("ने") + Tab.entries.map { t(it.words) }))
    }
}
