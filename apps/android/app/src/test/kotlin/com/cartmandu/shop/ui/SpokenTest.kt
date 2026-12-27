package com.cartmandu.shop.ui

import androidx.compose.material3.Text
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import com.cartmandu.shop.rules.Language
import com.cartmandu.shop.texts.testTexts
import com.cartmandu.shop.ui.parts.Sheet
import com.cartmandu.shop.ui.theme.ShopTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** What a screen reader says of the parts that Android's design library brings along. */
@RunWith(RobolectricTestRunner::class)
class SpokenTest {
    @get:Rule
    val screen = createComposeRule()

    private fun spoken(node: SemanticsNode): List<String> = with(node.config) {
        listOfNotNull(
            getOrNull(SemanticsProperties.PaneTitle),
            getOrNull(SemanticsProperties.StateDescription),
            getOrNull(SemanticsActions.OnClick)?.label,
            getOrNull(SemanticsActions.Dismiss)?.label,
            getOrNull(SemanticsActions.Collapse)?.label,
            getOrNull(SemanticsActions.Expand)?.label,
        ) + getOrNull(SemanticsProperties.ContentDescription).orEmpty()
    }

    private fun ofSheet(language: Language): List<String> {
        screen.setContent { ShopTheme(testTexts(language)) { Sheet("१", {}) { Text("२") } } }
        screen.onNodeWithText("२").assertExists()
        val all = SemanticsMatcher("anything") { true }
        return screen.onAllNodes(all, useUnmergedTree = true).fetchSemanticsNodes().flatMap(::spoken)
    }

    @Test
    fun `a sheet speaks Nepali in a Nepali app, on an English phone`() {
        val words = ofSheet(Language.NE)
        assertTrue("it says something", words.isNotEmpty())
        assertEquals(emptyList<String>(), words.filter { it.contains(Regex("[A-Za-z]")) })
    }

    @Test
    fun `and English in an English one`() {
        assertEquals(emptyList<String>(), ofSheet(Language.EN).filterNot { it.contains(Regex("[A-Za-z]")) })
    }
}
