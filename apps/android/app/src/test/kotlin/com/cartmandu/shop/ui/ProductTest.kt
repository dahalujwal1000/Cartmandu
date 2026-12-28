package com.cartmandu.shop.ui

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasAnyDescendant
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasScrollToIndexAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isSelectable
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeDown
import com.cartmandu.shop.data.DeliveryEstimate
import com.cartmandu.shop.data.DeliveryEstimates
import com.cartmandu.shop.data.ProductImage
import com.cartmandu.shop.json
import org.junit.Assert.assertEquals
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

    private val cart get() = screen.onNode(hasContentDescription("Cart") and hasClickAction())

    @Test
    fun `the cart is one tap away and says how many are in it`() {
        start("/products/goldstar-032?variant=v-41")
        sees(SHOES)
        screen.onNodeWithContentDescription("(1 item)").assertDoesNotExist()
        tap("Add to cart")
        until("one in the cart") { shop.cart.count == 1 }
        cart.assert(hasAnyDescendant(hasContentDescription("(1 item)")) or hasContentDescription("(1 item)"))
        cart.performClick()
        sees("Your cart (1 item)")
        screen.onNodeWithContentDescription("Back").performClick()
        sees("Add to cart")
    }

    private fun choose(seller: String) {
        scrollTo("Compare 2 sellers")
        screen.onNode(isSelectable() and hasText(seller, substring = true)).performScrollTo().performClick()
    }

    @Test
    fun `a tap on another seller buys from them`() {
        start("/products/goldstar-032?variant=v-41")
        sees("Best offer from")
        choose("Bina Traders")
        screen.onNode(isSelectable() and hasText("Bina Traders", substring = true)).assertIsSelected()
        screen.onNode(isSelectable() and hasText("Asha Store", substring = true)).assertIsNotSelected()
        tap("Add to cart")
        sees("Added to your cart.")
        assertEquals(listOf("o-41-bina"), fake.till.items.map { it.offerId })
        scrollTo("Selected offer from")
        sees("Rs. 1,850")
    }

    @Test
    fun `the seller stays chosen with another size, and it says when they don't have it`() {
        start("/products/goldstar-032?variant=v-42")
        scrollTo("Sold by 1 seller")
        screen.onNode(isSelectable() and hasText("Bina Traders", substring = true)).assertDoesNotExist() // the only one
        scrollTo("Rs. 1,900")
        scrollTo("Size (EU)")
        tap("41")
        choose("Asha Store")
        scrollTo("Selected offer from")
        scrollTo("Size (EU)")
        tap("42")
        sees("Asha Store does not have this size")
        sees("Best offer from")
    }

    @Test
    fun `pulled down it asks again`() {
        start("/products/goldstar-032")
        sees("Rs. 1,690")
        val before = fake.asked.count { it == "/products/goldstar-032" }
        fake.detail = fake.detail.copy(nameEn = "Goldstar 033 Shoes", nameNe = null)
        screen.onNode(hasScrollToIndexAction() and hasAnyDescendant(hasText(SHOES))).performTouchInput { swipeDown() }
        sees("Goldstar 033 Shoes")
        assertEquals(before + 1, fake.asked.count { it == "/products/goldstar-032" })
    }

    @Test
    fun `free delivery is not promised further than it goes`() {
        val free = fake.detail.variants.map { v -> v.copy(offers = v.offers.map { it.copy(deliveryFeePaisa = 0) }) }
        fake.detail = fake.detail.copy(variants = free)
        start("/products/goldstar-032?variant=v-41")
        sees("with free delivery in the seller's area")
        shop.prefs.district = "Kathmandu"
        fake.instead["/delivery/estimate"] = {
            json(DeliveryEstimates(listOf(DeliveryEstimate("o-41-asha", 1, 2, 0, true), DeliveryEstimate("o-41-bina", 1, 2, 5_000, true))))
        }
        reopen("/products/goldstar-032?variant=v-41")
        seesNot("in the seller's area")
        sees("with free delivery")
    }

    @Test
    fun `the seller's own number for a product is not shown`() {
        start("/products/goldstar-032?variant=v-41")
        scrollTo("Made for long walks")
        seesNot("SKU")
    }

    @Test
    fun `two fingers zoom the photo where it is, and it goes back when they let go`() {
        fake.detail = fake.detail.copy(images = List(2) { ProductImage("/a$it.webp", "/a$it-s.webp", "Shoes $it") })
        start("/products/goldstar-032")
        sees(SHOES)
        val save = screen.onNodeWithContentDescription("Sign in to save $SHOES")
        save.assertIsDisplayed()
        val onPhoto = Offset(400f, 500f)
        screen.onRoot().performTouchInput {
            down(1, onPhoto + Offset(-20f, 0f))
            down(2, onPhoto + Offset(20f, 0f))
            repeat(6) {
                moveBy(1, Offset(-20f, 0f), delayMillis = 0)
                moveBy(2, Offset(20f, 0f))
            }
        }
        until("nothing in the way") { screen.onAllNodesWithContentDescription("Sign in to save $SHOES").fetchSemanticsNodes().isEmpty() }
        screen.onRoot().performTouchInput {
            up(1)
            up(2)
        }
        until("as before") { screen.onAllNodesWithContentDescription("Sign in to save $SHOES").fetchSemanticsNodes().isNotEmpty() }
        screen.onNodeWithContentDescription("Close photos").assertDoesNotExist()
        screen.onNodeWithContentDescription("Photo 1 of 2").assertExists("and no other photo came")
    }
}
