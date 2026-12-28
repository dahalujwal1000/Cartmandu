package com.cartmandu.shop.ui

import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import org.junit.Assert.assertEquals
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
