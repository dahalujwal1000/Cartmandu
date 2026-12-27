package com.cartmandu.shop.ui

import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performClick
import androidx.core.net.toUri
import com.cartmandu.shop.data.value
import org.junit.Assert.assertEquals
import org.junit.Test

private const val KHUKURI = "Save Khukuri to your wishlist"
private const val SHOES = "Save Goldstar 032 Shoes to your wishlist"

class WishlistTest : ScreenTest() {
    private val wishes get() = fake.wishes

    /** The same product can be on a page more than once. */
    private fun heart(name: String) = screen.onAllNodesWithContentDescription(name).onFirst()

    private fun seesHeart(name: String) = until("the heart \"$name\"") {
        screen.onAllNodes(hasContentDescription(name)).fetchSemanticsNodes().isNotEmpty()
    }

    private fun saved() = wishes.items.map { it.product.slug }

    /** The page that shows the list, for somebody who is signed in. */
    private fun openList() {
        signedIn()
        start("/wishlist")
        sees("Wishlist")
    }

    @Test
    fun `a heart counts at once, on every card of that product`() {
        wishes.changeMs = 300
        signedIn()
        start()
        seesHeart(KHUKURI)
        heart(KHUKURI).assertIsOff().performClick().assertIsOn()
        assertEquals("the server has not answered yet", emptyList<String>(), saved())
        until("saved") { saved() == listOf("khukuri") }
        heart(KHUKURI).assertIsOn()
    }

    @Test
    fun `quick taps go one after the other, and the last one stays`() {
        wishes.changeMs = 50
        signedIn()
        start()
        seesHeart(KHUKURI)
        repeat(3) { heart(KHUKURI).performClick() }
        heart(KHUKURI).assertIsOn()
        until("three answers") { wishes.sent.size == 3 }
        assertEquals(listOf("PUT khukuri", "DELETE khukuri", "PUT khukuri"), wishes.sent.toList())
        until("nothing on its way") { shop.wishes.state.value?.items?.size == 1 }
        heart(KHUKURI).assertIsOn()
    }

    @Test
    fun `a full list says so, and the heart is empty again`() {
        wishes.full = true
        signedIn()
        start()
        seesHeart(KHUKURI)
        heart(KHUKURI).performClick()
        sees("Khukuri was not saved")
        sees("Your wishlist is full.")
        heart(KHUKURI).assertIsOff()
    }

    @Test
    fun `a guest signs in, and the product is saved`() {
        start("/products/goldstar-032")
        seesHeart("Sign in to save Goldstar 032 Shoes")
        heart("Sign in to save Goldstar 032 Shoes").performClick()
        type("Email address", "asha@example.com")
        type("Password", "right-words")
        tap("Sign in")
        seesHeart(SHOES)
        heart(SHOES).assertIsOn()
        until("saved") { saved() == listOf("goldstar-032") }
    }

    @Test
    fun `a guest who turns back saves nothing`() {
        start("/products/goldstar-032")
        seesHeart("Sign in to save Goldstar 032 Shoes")
        heart("Sign in to save Goldstar 032 Shoes").performClick()
        sees("Forgot password?")
        screen.onNodeWithContentDescription("Back").performClick()
        seesHeart("Sign in to save Goldstar 032 Shoes")
        signedIn()
        seesHeart(SHOES)
        heart(SHOES).assertIsOff()
        assertEquals(emptyList<String>(), wishes.sent.toList())
    }

    @Test
    fun `the list says what got cheaper, and tells when something is back`() {
        wishes.items += wishes.item("goldstar-032") { copy(priceAtAddPaisa = 200_000) }
        wishes.items += wishes.item("khukuri") { copy(product = product.copy(inStock = false)) }
        openList()
        sees("Was Rs. 2,000 when you saved it")
        tap("Tell me when it is back in stock")
        until("asked for") { wishes.items.last().wantsStockAlert }
        until("the tick") { shop.wishes.state.value!!.items.last().wantsStockAlert }
    }

    @Test
    fun `without a choice it goes into the cart, with one the product page opens`() {
        wishes.items += wishes.item("goldstar-032")
        openList()
        seesHeart(SHOES)
        screen.onNodeWithContentDescription("Add to cart: Goldstar 032 Shoes").performClick()
        sees("Choose a size first")
        screen.onNodeWithContentDescription("Back").performClick()
        sees("Products you saved.")
        fake.detail = fake.detail.copy(variants = fake.detail.variants.take(1).map { it.copy(attributes = emptyMap()) })
        screen.onNodeWithContentDescription("Add to cart: Goldstar 032 Shoes").performClick()
        tap("View cart")
        sees("Your cart (1 item)")
    }

    @Test
    fun `one that is taken off stays in its place until the page is left`() {
        wishes.items += wishes.item("goldstar-032")
        wishes.items += wishes.item("khukuri")
        openList()
        seesHeart(SHOES)
        heart(SHOES).performClick()
        seesHeart("Undo: Goldstar 032 Shoes")
        until("taken off") { saved() == listOf("khukuri") }
        sees("Goldstar 032 Shoes")
        screen.onNodeWithContentDescription("Undo: Goldstar 032 Shoes").performClick()
        until("back") { "goldstar-032" in saved() }
        heart(SHOES).assertIsOn().performClick()
        until("taken off") { saved() == listOf("khukuri") }
        screen.onNodeWithContentDescription("Back").performClick()
        tap("Account")
        tap("Wishlist")
        sees("Khukuri")
        seesNot("Goldstar 032 Shoes")
    }

    @Test
    fun `one that is on its way off the list is not in it`() {
        wishes.items += wishes.item("goldstar-032")
        wishes.items += wishes.item("khukuri")
        signedIn()
        start("/products/goldstar-032")
        until("the list") { shop.wishes.state.value?.items?.size == 2 }
        seesHeart(SHOES)
        wishes.changeMs = 600
        heart(SHOES).performClick()
        screen.runOnIdle { openLink(nav, "${shop.api.shop}/wishlist".toUri()) }
        sees("Khukuri")
        until("taken off") { shop.wishes.state.value?.items?.size == 1 }
        seesNot("Goldstar 032 Shoes")
    }

    @Test
    fun `without an account the list offers to sign in, and nobody sees the last person's`() {
        wishes.items += wishes.item("khukuri")
        openList()
        sees("Khukuri")
        screen.runOnIdle { shop.session.leave() }
        sees("Your wishlist is kept in your account.")
        seesNot("Khukuri")
    }

    @Test
    fun `an empty list says how to fill it`() {
        openList()
        sees("Nothing saved yet.")
        tap("All products")
        sees("Khukuri")
    }
}
