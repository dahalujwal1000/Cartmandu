package com.cartmandu.shop.ui

import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import com.cartmandu.shop.data.CartItem
import com.cartmandu.shop.data.DeliveryEstimate
import com.cartmandu.shop.refusal
import java.util.concurrent.CountDownLatch
import org.junit.Assert.assertEquals
import org.junit.Test

/** The cart asks the same for delivery as the page of the product before it and the checkout after it. */
class CartDeliveryTest : ScreenTest() {
    /** One seller's thing: [offer] ends with the seller's name. */
    private fun thing(offer: String, name: String, paisa: Long) = CartItem(
        id = "line-$offer", offerId = offer, productSlug = "goldstar-032", nameEn = name, variantAttributes = emptyMap(),
        unitPricePaisa = paisa, quantity = 1, lineTotalPaisa = paisa, maxQuantity = 5, codAvailable = true,
    )

    private fun openCart(district: String?, vararg things: CartItem) {
        shop.prefs.district = district
        start("/products/goldstar-032?variant=v-41")
        tap("Add to cart")
        sees("Added to your cart.")
        if (things.isNotEmpty()) fake.till.items = things.toList()
        tap("View cart")
        sees("Your cart (")
        if (things.isNotEmpty()) {
            screen.runOnIdle { shop.cart.load() }
            sees(things.first().nameEn)
        }
    }

    @Test
    fun `the cart has the same fee and the same words on cash as the page of the product`() {
        shop.prefs.district = "Dolpa"
        start("/products/goldstar-032?variant=v-41")
        sees("Rs. 1,940")
        tap("Add to cart")
        sees("Added to your cart.")
        tap("View cart")
        sees("Your cart (1 item)")
        sees("Delivery in 5–8 days · Rs. 350 delivery")
        sees("Delivery to Dolpa")
        sees("Rs. 1,940")
        sees("No cash on delivery")
        seesNot("Rs. 1,690")
        assertEquals(emptyList<String>(), texts("Cash on delivery"))
    }

    @Test
    fun `every seller sends a parcel of their own, and each has its own fee and days`() {
        fake.terms = { _, offer ->
            if (offer.endsWith("bina")) DeliveryEstimate(offer, 3, 4, 20_000, true) else DeliveryEstimate(offer, 1, 2, 5_000, true)
        }
        openCart("Lalitpur", thing("a-asha", "Shawl", 100_000), thing("b-bina", "Lamp", 200_000))
        sees("Delivery in 1–2 days · Rs. 50 delivery")
        sees("Delivery in 3–4 days · Rs. 200 delivery")
        sees("Rs. 250")
        sees("Rs. 3,250")
    }

    @Test
    fun `what one seller sends goes together, for the highest fee and the longest time`() {
        fake.terms = { _, offer ->
            if (offer == "a-asha") DeliveryEstimate(offer, 2, 3, 5_000, true) else DeliveryEstimate(offer, 1, 6, 20_000, true)
        }
        openCart("Lalitpur", thing("a-asha", "Shawl", 100_000), thing("b-asha", "Lamp", 200_000))
        sees("Delivery in 2–6 days · Rs. 200 delivery")
        sees("Rs. 3,200")
    }

    @Test
    fun `free delivery near the seller is not promised elsewhere`() {
        fake.till.fee = 0
        fake.terms = { _, offer -> DeliveryEstimate(offer, 5, 8, 25_000, false) }
        openCart("Humla", thing("a-asha", "Shawl", 100_000))
        sees("Rs. 250 delivery")
        sees("Rs. 1,250")
        seesNot("Free delivery")
    }

    @Test
    fun `before a district is chosen the fee is the one near the seller, and cash is not promised`() {
        openCart(null)
        sees("Rs. 100 delivery near the seller")
        sees("Choose district")
        sees("Rs. 1,690")
        assertEquals(emptyList<String>(), texts("Cash on delivery") + texts("cash on delivery ·"))
    }

    @Test
    fun `another district can be chosen in the cart, and the total follows`() {
        openCart("Kathmandu")
        sees("Rs. 1,640")
        tap("Deliver to")
        tap("Dolpa")
        sees("Rs. 1,940")
        seesNot("Rs. 1,640")
        assertEquals("Dolpa", shop.prefs.district)
    }

    @Test
    fun `while delivery there is not known the cart shows no other fee, and asks again after a tap`() {
        fake.instead["/delivery/estimate"] = { refusal(500, "internal_error") }
        openCart("Dolpa")
        sees("Days, fee and cash on delivery are not known yet")
        assertEquals("the fee near the seller", emptyList<String>(), texts("Rs. 1,690") + texts("Rs. 100"))
        screen.onNodeWithText("Proceed to checkout").assertIsEnabled()
        fake.instead.clear()
        screen.onNode(hasText("Try again") and hasClickAction()).performClick()
        sees("Rs. 1,940")
        seesNot("not known yet")
    }

    @Test
    fun `a late answer for the district before changes nothing`() {
        val late = CountDownLatch(1)
        openCart("Kathmandu")
        sees("Rs. 1,640")
        fake.heldTerms = { district -> late.takeIf { district == "Lalitpur" } }
        tap("Deliver to")
        tap("Lalitpur")
        seesNot("Rs. 1,640")
        tap("Deliver to")
        tap("Dolpa")
        sees("Rs. 1,940")
        late.countDown()
        later(300)
        sees("Rs. 1,940")
    }

    @Test
    fun `a parcel with nothing ticked in it costs nothing and promises nothing`() {
        openCart("Kathmandu")
        sees("Rs. 50 delivery")
        screen.onNodeWithContentDescription("Include Goldstar 032 Shoes in checkout").performClick()
        sees("Tick at least one item")
        seesNot("Then the cart shows days")
        seesNot("Rs. 50 delivery")
        seesNot("Free delivery")
    }

    @Test
    fun `a seller who never takes cash is known without a district`() {
        openCart(null, thing("a-asha", "Shawl", 100_000).copy(codAvailable = false))
        sees("No cash on delivery")
    }
}
