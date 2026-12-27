package com.cartmandu.shop.ui

import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.text.TextLayoutResult
import com.cartmandu.shop.rules.Language
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

private const val LARGE = 1.5f

/** Who sets the phone to large text still has to read the bars, also on a narrow phone. Drawn with
 *  the real letters; in the other tests each is one pixel wide. */
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "w360dp-h740dp-xhdpi")
class LargeTextTest : ScreenTest() {
    @Before
    fun large() = RuntimeEnvironment.setFontScale(LARGE)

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
