package com.cartmandu.shop.ui

import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performClick
import com.cartmandu.shop.data.GoesWith
import com.cartmandu.shop.refusal
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Before
import org.junit.Test

/** What goes well with a product, bought in one go. */
class TogetherTest : ScreenTest() {
    @Before
    fun khukuriGoesWithIt() {
        fake.together = listOf(GoesWith(fake.khukuri, "goes_with", "o-k", "asha", 380_000, 12_000))
    }

    @Test
    fun `both go in the cart, for one delivery when one shop sends them`() {
        start("/products/goldstar-032?variant=v-41")
        scrollTo("Goes well with this")
        scrollTo("Rs. 5,390 for the items + Rs. 120 delivery")
        sees("Rs. 5,510")
        sees("Both come from Asha Store in one parcel.")
        tap("Add both to cart")
        sees("Added to your cart.")
        assertEquals(listOf("o-41-asha", "o-k"), fake.till.items.map { it.offerId })
    }

    @Test
    fun `without its tick the other thing stays out`() {
        start("/products/goldstar-032?variant=v-41")
        scrollTo("Add both to cart")
        screen.onNodeWithContentDescription("Include Khukuri").performClick()
        sees("Rs. 1,590 for the items + Rs. 100 delivery")
        tap("Add this item to cart")
        sees("Added to your cart.")
        assertEquals(listOf("o-41-asha"), fake.till.items.map { it.offerId })
    }

    @Test
    fun `it asks for the size first`() {
        start("/products/goldstar-032")
        scrollTo("Add both to cart")
        tap("Add both to cart")
        sees("Choose a size first")
        assertFalse(fake.asked.any { it == "/cart/items" })
    }

    @Test
    fun `it says which one could not be added`() {
        start("/products/goldstar-032?variant=v-41")
        scrollTo("Add both to cart")
        fake.instead["/cart/items"] = { refusal(409, "out_of_stock") }
        tap("Add both to cart")
        sees("Goldstar 032 Shoes could not be added.")
    }
}
