package com.cartmandu.shop.ui

import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import com.cartmandu.shop.data.ProductPage
import com.cartmandu.shop.json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class SearchTest : ScreenTest() {
    private fun openSearch() {
        start()
        sees("Khukuri")
        screen.onNode(hasContentDescription("Search Cartmandu", substring = true)).performClick()
        sees("Shop by category")
    }

    @Test
    fun `the search has a button, not only the key on the keyboard`() {
        openSearch()
        val button = screen.onNodeWithContentDescription("Search")
        button.assertIsNotEnabled()
        screen.onNode(hasSetTextAction()).performTextInput("shoe")
        button.performClick()
        sees("Results for “shoe”")
    }

    @Test
    fun `a misspelled search says what it was read as, and can be searched as it was typed`() {
        fake.instead["/products"] = {
            val asTyped = "as_typed=true" in fake.asked.last { it.startsWith("/products?") }
            json(ProductPage(fake.shelf, corrected = "shoes".takeIf { !asTyped }))
        }
        start("/products?q=shose")
        sees("Showing results for “shoes”")
        seesNot("Results for “shoes”") // not the same thing twice
        tap("Search instead for “shose”")
        sees("Results for “shose”")
        sees("Khukuri")
        seesNot("Showing results for “shoes”")
        screen.onNodeWithContentDescription("Back").performClick()
        sees("Showing results for “shoes”")
    }

    @Test
    fun `a link can ask for a search as it was typed`() {
        start("/products?q=shose&as_typed=true")
        sees("Results for “shose”")
        assertTrue(fake.asked.any { "q=shose" in it && "as_typed=true" in it })
    }

    @Test
    fun `one old search can go, the others stay`() {
        for (q in listOf("cap", "kettle", "tea")) shop.prefs.searched(q)
        openSearch()
        sees("kettle")
        screen.onNodeWithContentDescription("Remove “kettle” from your searches").performClick()
        seesNot("kettle")
        sees("cap")
        assertEquals(listOf("tea", "cap"), shop.prefs.searches)
        openShop()
        assertEquals(listOf("tea", "cap"), shop.prefs.searches)
    }
}
