package com.cartmandu.shop.ui

import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isEnabled
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performClick
import com.cartmandu.shop.data.DeliveryEstimate
import com.cartmandu.shop.data.Offer
import com.cartmandu.shop.data.PaymentOption
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.robolectric.Shadows.shadowOf

/** The app takes cash only. Where there is none it says so early, and says what to do then. */
class NoCashTest : TillTest() {
    /** Size 41, from Asha Store for less than from Bina Traders. */
    private fun sell(change: (Offer) -> Offer) {
        fake.detail = fake.detail.copy(variants = fake.detail.variants.map { it.copy(offers = it.offers.map(change)) })
    }

    private fun waits(button: String) = screen.onNode(hasText(button, substring = true) and hasClickAction()).assertIsNotEnabled()

    private fun works(button: String) = until("\"$button\" to tap") {
        screen.onAllNodes(hasText(button, substring = true) and hasClickAction() and isEnabled()).fetchSemanticsNodes().isNotEmpty()
    }

    /** The words right above the button at the bottom, not the same ones further up in the page. */
    private fun tapLast(words: String) {
        sees(words)
        screen.onAllNodes(hasText(words) and hasClickAction()).onLast().performClick()
    }

    private fun typeTheRest() {
        type("Recipient's name", "Sita Rai")
        type("Mobile number", "+977 981-234 5678")
        type("Municipality / Rural municipality", "Thuli Bheri")
        type("Nearest landmark (optional)", "By the bridge")
    }

    @Test
    fun `where nobody takes cash the page of the product says so, and a counter is one tap away`() {
        shop.prefs.district = "Dolpa"
        start("/products/goldstar-032?variant=v-41")
        sees("There is no cash on delivery in Dolpa")
        waits("Buy now")
        tap("Collect from a pickup point")
        sees("1. Delivery address")
        typeTheRest()
        tap("Continue")
        sees("New Road counter")
        waits("Place order")
        tap("New Road counter")
        until("a price for the counter") { fake.asked.count { it == "/checkout/quote" } == 2 }
        tap("Place order")
        sees("CM-001001")
        assertEquals("p1", fake.till.orders.single().second.pickupPointId)
    }

    @Test
    fun `instead of a seller who takes no cash another one can be chosen at once`() {
        sell { it.copy(codAvailable = it.sellerName != "Asha Store") }
        start("/products/goldstar-032?variant=v-41")
        sees("Asha Store doesn't take cash on delivery")
        waits("Buy now")
        tap("Buy from Bina Traders for Rs. 1,850")
        seesNot("doesn't take cash on delivery")
        tap("Buy now")
        sees("1. Delivery address")
        assertEquals("o-41-bina", fake.till.items.single().offerId)
    }

    /** On a far road nobody is paid in cash, except by a neighbour. */
    private fun cashInDolpaOnlyFrom(seller: String) {
        fake.terms = { _, offer -> DeliveryEstimate(offer, 5, 8, 35_000, codAvailable = offer.endsWith(seller)) }
        shop.prefs.district = "Dolpa"
    }

    @Test
    fun `where one seller does take cash it says so, and not that there is none`() {
        cashInDolpaOnlyFrom("bina")
        start("/products/goldstar-032?variant=v-41")
        sees("Asha Store takes no cash on delivery in Dolpa")
        seesNot("There is no cash on delivery in Dolpa")
        sees("Collect from a pickup point")
        waits("Buy now")
        tap("Buy from Bina Traders for Rs. 2,100")
        seesNot("no cash on delivery")
        tap("Buy now")
        sees("1. Delivery address")
        assertEquals("o-41-bina", fake.till.items.single().offerId)
    }

    @Test
    fun `it names a seller who takes cash at this door, not a cheaper one who only takes it elsewhere`() {
        val (asha, bina) = fake.detail.variants.first().offers
        val chet = bina.copy(id = "o-41-chet", sellerId = "chet", sellerSlug = "chet", sellerName = "Chet Shoes", pricePaisa = 199_000)
        val offers = listOf(asha.copy(codAvailable = false), bina, chet)
        fake.detail = fake.detail.copy(variants = listOf(fake.detail.variants.first().copy(offers = offers)))
        cashInDolpaOnlyFrom("chet")
        start("/products/goldstar-032?variant=v-41")
        sees("Asha Store doesn't take cash on delivery")
        sees("Buy from Chet Shoes for")
        assertEquals(emptyList<String>(), texts("Buy from Bina Traders for"))
    }

    @Test
    fun `when no seller takes cash it leads to similar things, and not to a counter`() {
        sell { it.copy(codAvailable = false) }
        shop.prefs.district = "Dolpa"
        start("/products/goldstar-032?variant=v-41")
        sees("No seller takes cash on delivery for this")
        waits("Buy now")
        assertEquals(emptyList<String>(), texts("Collect from a pickup point"))
        tapLast("See everything in Men's Footwear")
        sees("Khukuri")
        assertTrue(fake.asked.any { it.startsWith("/products?") && "category=mens-footwear" in it })
    }

    @Test
    fun `the cart says it above its button, and leads to a counter as well`() {
        shop.prefs.district = "Dolpa"
        start("/products/goldstar-032?variant=v-41")
        tap("Add to cart")
        tap("View cart")
        sees("There is no cash on delivery in Dolpa")
        waits("Proceed to checkout")
        tap("Collect from a pickup point")
        sees("1. Delivery address")
        typeTheRest()
        tap("Continue")
        sees("New Road counter")
    }

    @Test
    fun `in the cart the thing that can't be paid in cash has a name, and the rest can be ordered without it`() {
        sell { it.copy(codAvailable = false) }
        start("/products/goldstar-032?variant=v-41")
        tap("Add to cart")
        tap("View cart")
        sees("Goldstar 032 Shoes can't be paid in cash")
        waits("Proceed to checkout")
        fake.till.items += fake.till.items.single().copy(id = "line-b", offerId = "b-bina", nameEn = "Lamp", codAvailable = true)
        screen.onNodeWithContentDescription("Include Goldstar 032 Shoes in checkout").performClick()
        seesNot("can't be paid in cash")
        works("Proceed to checkout")
        screen.onNodeWithContentDescription("Include Goldstar 032 Shoes in checkout").performClick()
        sees("can't be paid in cash")
        tap("See other sellers")
        sees("Buy now")
    }

    @Test
    fun `at the last look a counter is offered right above the button, and what was typed stays`() {
        buyNow()
        typeAddress("Dolpa")
        tap("Continue")
        sees("There is no cash on delivery in Dolpa")
        waits("Place order")
        tapLast("Collect from a pickup point")
        sees("New Road counter")
        tap("New Road counter")
        until("a price for the counter") { fake.asked.count { it == "/checkout/quote" } == 2 }
        works("Place order")
        screen.onNodeWithContentDescription("Back").performClick()
        sees("Sita Rai")
    }

    @Test
    fun `a seller who takes no cash any more has a name at the last look, and the cart is one tap away`() {
        buyNow()
        typeAddress()
        fake.till.items = fake.till.items.map { it.copy(codAvailable = false) }
        tap("Continue")
        sees("Asha Store doesn't take cash on delivery")
        waits("Place order")
        tap("Back to cart")
        sees("Goldstar 032 Shoes can't be paid in cash")
    }

    @Test
    fun `an order that needs a deposit leads to what can change that, and what was typed stays`() {
        fake.till.cash = PaymentOption("cod", false, "deposit_unavailable", 50_000, listOf("guest_checkout", "incomplete_address"))
        buyNow()
        typeAddress()
        tap("Continue")
        sees("This order needs a deposit paid online")
        waits("Place order")
        assertEquals("nothing in the cart is a reason", emptyList<String>(), texts("Back to cart"))
        tap("Change the address")
        sees("1. Delivery address")
        sees("Sita Rai")
        tap("Continue")
        sees("This order needs a deposit paid online")
        tapLast("Sign in")
        sees("Password")
    }

    @Test
    fun `where the website takes a payment online, somebody with an account finds the same cart there`() {
        fake.till.addresses += home("a1", "Sita Rai", default = true)
        fake.till.cash = PaymentOption("cod", available = true, depositPaisa = 50_000, depositReasons = listOf("high_order_value"))
        fake.till.online = listOf(PaymentOption("esewa", available = true))
        signedIn()
        buyNow()
        tap("Continue")
        sees("This order needs a deposit paid online")
        waits("Place order")
        sees("Back to cart")
        tap("Pay on the website")
        assertEquals("${shop.api.shop}/login?next=%2Fcart", shadowOf(screen.activity).nextStartedActivity.dataString)
    }

    @Test
    fun `an address that has to be changed doesn't send to the door what was to be collected`() {
        lastLook()
        collectAt("New Road counter")
        until("a price for the counter") { fake.asked.count { it == "/checkout/quote" } == 2 }
        screen.onNodeWithContentDescription("Back").performClick()
        type("Recipient's name", "Hari Rai")
        tap("Continue")
        sees("New Road counter")
        waits("Place order")
        sees("Choose a pickup point")
    }

    @Test
    fun `an app that the phone has closed doesn't forget either that it was to be collected`() {
        lastLook()
        tap("Collect from a pickup point")
        sees("New Road counter")
        closedByAndroid()
        sees("1. Delivery address")
        tap("Continue")
        sees("New Road counter")
        waits("Place order")
    }
}
