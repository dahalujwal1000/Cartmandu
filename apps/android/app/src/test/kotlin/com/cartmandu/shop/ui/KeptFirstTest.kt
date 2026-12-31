package com.cartmandu.shop.ui

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.onNodeWithText
import com.cartmandu.shop.data.Address
import com.cartmandu.shop.data.Category
import com.cartmandu.shop.data.Load
import com.cartmandu.shop.data.SaleEvent
import com.cartmandu.shop.data.value
import com.cartmandu.shop.json
import com.cartmandu.shop.message
import com.cartmandu.shop.refusal
import com.cartmandu.shop.talk
import java.time.Instant
import mockwebserver3.MockResponse
import org.junit.Assert.assertEquals
import org.junit.Test

private const val SHOES = "Goldstar 032 Shoes"
private const val AWAY = "The shop doesn't answer right now"

/** The shop's server sleeps when nobody visits, and wakes up slowly. What the phone has from the last
 *  time is there at once, and the server's answer takes its place. */
class KeptFirstTest : ScreenTest() {
    private fun broken() {
        fake.instead["/"] = { MockResponse(code = 502, body = "<html>Bad gateway</html>") }
    }

    /** The strip knocks every 15 seconds; here it doesn't take that long. */
    private fun repaired() {
        fake.instead.clear()
        until("the shop back") {
            shop.knock()
            !shop.net.offline
        }
    }

    @Test
    fun `home is there at once`() {
        start()
        sees("Popular right now")
        sees("Khukuri")
        fake.sleep()
        openShop()
        sees("Popular right now")
        sees("Khukuri")
    }

    @Test
    fun `a list is there as it was, and then as it is now`() {
        start("/products")
        sees(SHOES)
        fake.shelf = listOf(fake.khukuri)
        val wake = fake.sleep()
        reopen("/products")
        sees(SHOES)
        wake.countDown()
        sees("Khukuri")
        seesNot(SHOES)
    }

    @Test
    fun `another order that was looked at before is there at once too`() {
        fake.shelf = listOf(fake.shoes)
        start("/products")
        sees(SHOES)
        fake.shelf = listOf(fake.shoes, fake.khukuri)
        tap("Newest")
        tap("Price: low to high")
        sees("Khukuri") // the answer is here, not only asked for
        tap("Price: low to high")
        fake.shelf = listOf(fake.khukuri)
        tap("Newest")
        seesNot(SHOES)
        fake.sleep()
        tap("Newest")
        tap("Price: low to high")
        sees(SHOES)
    }

    @Test
    fun `a product is there at once, and what has changed takes its place`() {
        start("/products/goldstar-032")
        sees("Asha Store")
        fake.detail = fake.detail.copy(nameEn = "Goldstar 033 Shoes")
        val wake = fake.sleep()
        reopen("/products/goldstar-032")
        sees(SHOES)
        sees("Add to cart")
        wake.countDown()
        sees("Goldstar 033 Shoes")
        seesNot(SHOES)
    }

    @Test
    fun `a product that is gone doesn't stay`() {
        start("/products/goldstar-032")
        sees("Asha Store")
        fake.instead["/products/goldstar-032"] = { refusal(404, "product_not_found") }
        val wake = fake.sleep()
        reopen("/products/goldstar-032")
        sees("Add to cart")
        wake.countDown()
        sees("Back to all products")
        seesNot("Add to cart")
    }

    @Test
    fun `when the shop is broken the last page stays, and says why it is old`() {
        start("/products/goldstar-032")
        sees("Asha Store")
        broken()
        reopen("/products/goldstar-032")
        sees(AWAY)
        sees("Asha Store")
        repaired()
        seesNot(AWAY)
    }

    @Test
    fun `a busy shop doesn't take the page away`() {
        start("/products")
        sees(SHOES)
        fake.instead["/products"] = { refusal(429, "rate_limited") }
        val asked = fake.asked.count { it.startsWith("/products?") }
        reopen("/products")
        until("asked again") { fake.asked.count { it.startsWith("/products?") } > asked }
        later(200)
        sees(SHOES)
        seesNot(AWAY)
    }

    @Test
    fun `on home a broken shop takes only the products away`() {
        broken()
        start()
        sees("This page did not load")
        sees("Gifts from Nepal")
        sees("Groceries")
        repaired()
        sees("Khukuri")
        seesNot("This page did not load")
    }

    @Test
    fun `a sale that ended since is not shown again`() {
        val now = Instant.now()
        val sale = SaleEvent("winter", "Winter Sale", "हिउँदे सेल", "${now.minusSeconds(60)}", "${now.plusSeconds(3)}", "running")
        fake.instead["/sales/current"] = { json(listOf(sale)) }
        start()
        sees("Winter Sale")
        fake.sleep()
        later(3_000)
        openShop()
        sees("Khukuri")
        seesNot("Winter Sale")
    }

    @Test
    fun `categories of the last time don't count as the answer`() {
        start("/categories")
        sees("Nepali Handicrafts")
        fake.instead["/categories"] = { json(listOf(Category("garden", "Garden", "बगैंचा"))) }
        val wake = fake.sleep()
        reopen("/categories")
        sees("Nepali Handicrafts")
        wake.countDown()
        sees("Garden")
        seesNot("Nepali Handicrafts")
    }

    @Test
    fun `the cart is there with what was put in last`() {
        start("/products/goldstar-032?variant=v-41")
        tap("Add to cart")
        sees("Added to your cart.")
        fake.sleep()
        openShop()
        tap("Cart")
        sees("Your cart (1 item)")
        sees(SHOES)
    }

    @Test
    fun `the hearts are there with the one that was tapped last`() {
        signedIn()
        start()
        until("the wishlist") { shop.wishes.state is Load.Ready }
        screen.runOnIdle { shop.wishes.save("khukuri", true) { error("not saved") } }
        until("saved") { shop.wishes.state.value?.items?.size == 1 }
        fake.sleep()
        openShop()
        until("still saved") { shop.wishes.isSaved("khukuri") }
    }

    @Test
    fun `what was read elsewhere is not counted as new again`() {
        fake.account.tell("buyer.order_confirmed")
        signedIn()
        start("/notifications")
        sees("is confirmed")
        assertEquals(1, shop.news.unread)
        fake.sleep()
        reopen("/notifications")
        sees("is confirmed")
        assertEquals("only the server knows", 0, shop.news.unread)
    }

    @Test
    fun `new messages come into view under the ones that were read before`() {
        fake.talks.all += talk("t-1")
        repeat(30) { fake.talks.messages += message("m-$it", "Old message $it") }
        signedIn()
        start("/messages/t-1")
        sees("Old message 29")
        repeat(4) { fake.talks.messages += message("n-$it", "New message $it") }
        val wake = fake.sleep()
        reopen("/messages/t-1")
        sees("Old message 29")
        wake.countDown()
        sees("New message 3")
        screen.onNodeWithText("New message 3").assertIsDisplayed()
    }

    @Test
    fun `an order goes to no address of the last time`() {
        fun address(id: String, name: String) =
            Address(id, name, "9812345678", "Bagmati", "Kathmandu", "Kathmandu", 4, "Baluwatar", "Blue gate", true, emptyList())
        fake.till.addresses += address("a1", "Old Home")
        signedIn()
        start()
        tap("Account")
        tap("Saved addresses")
        sees("Old Home")
        fake.till.addresses[0] = address("a2", "New Home")
        val answer = fake.hold("/addresses")
        reopen("/products/goldstar-032?variant=v-41")
        val asked = fake.asked.count { it == "/addresses" }
        tap("Buy now")
        until("the addresses asked for") { fake.asked.count { it == "/addresses" } > asked }
        later(300)
        seesNot("Old Home")
        answer.countDown()
        sees("New Home")
    }
}
