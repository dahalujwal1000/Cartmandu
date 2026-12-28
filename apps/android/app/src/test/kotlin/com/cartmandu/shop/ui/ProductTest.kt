package com.cartmandu.shop.ui

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.onNodeWithText
import org.junit.Test

private const val SHOES = "Goldstar 032 Shoes"

/** The page of one product. */
class ProductTest : ScreenTest() {
    @Test
    fun `it opens with what its card showed, before the shop answers`() {
        start("/products")
        sees(SHOES)
        val answer = fake.hold("/products/goldstar-032")
        tap(SHOES)
        seesNot("Filters")
        screen.onNodeWithText(SHOES).assertIsDisplayed()
        screen.onNodeWithText("Rs. 1,690").assertIsDisplayed()
        screen.onNodeWithText("Add to cart").assertIsNotEnabled()
        answer.countDown()
        sees("Choose a size first")
        screen.onNodeWithText("Add to cart").assertIsEnabled()
        screen.onNodeWithText(SHOES).assertIsDisplayed()
    }

    @Test
    fun `from a link it waits with nothing but boxes`() {
        val answer = fake.hold("/products/goldstar-032")
        start("/products/goldstar-032")
        seesNot("Popular right now")
        seesNot(SHOES)
        answer.countDown()
        sees(SHOES)
    }
}
