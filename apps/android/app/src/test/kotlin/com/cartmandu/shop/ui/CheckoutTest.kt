package com.cartmandu.shop.ui

import android.content.ClipboardManager
import android.content.Context
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.test.core.app.ApplicationProvider
import com.cartmandu.shop.data.PaymentOption
import com.cartmandu.shop.refusal
import com.cartmandu.shop.rules.Language
import com.cartmandu.shop.rules.formatDay
import com.cartmandu.shop.rules.kathmanduToday
import java.util.concurrent.TimeUnit
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.robolectric.annotation.Config

class CheckoutTest : TillTest() {
    @Test
    fun `delivery costs what the cart said for this district, so there is nothing to explain`() {
        fake.till.addresses += home("a1", "Sita Rai", default = true)
        fake.till.feeTo = { 5_000 }
        shop.prefs.district = "Kathmandu"
        signedIn()
        buyNow()
        tap("Continue")
        sees("Place order")
        sees("Rs. 1,640")
        seesNot("The cart estimate was")
    }

    @Test
    @Config(sdk = [OLDEST, USUAL])
    fun `a guest orders with cash on delivery`() {
        buyNow()
        typeAddress()
        tap("Continue")
        sees("Sita Rai · 9812345678")
        reach("Arrives")
        sees("Rs. 1,690")
        tap("Place order")
        sees("Thank you! Your order is placed.")
        assertEquals("only a number that can be tracked", listOf("CM-001001-1"), texts("CM-"))
        sees("Pay in cash when it arrives.")
        sees("When the rider reaches you")
        val days = listOf(1L, 3L).map { formatDay(kathmanduToday().plusDays(it).toString(), Language.EN, bs = true) }
        sees("Expected ${days[0]} to ${days[1]}")
        sees("Keep this number")

        val (key, order) = fake.till.orders.single()
        assertTrue(key.isNotEmpty())
        assertEquals("cod" to 169_000L, order.paymentMethod to order.expectedTotalPaisa)
        assertEquals("Bagmati" to "Kathmandu", order.address?.province to order.address?.district)
        assertEquals("9812345678", order.address?.phone)
        screen.runOnIdle { nav.popBackStack() }
        sees("Add to cart")
    }

    @Test
    fun `each parcel's number can be copied, to find it later`() {
        fake.till.parcels = 2
        lastLook()
        tap("Place order")
        sees("Your order numbers")
        for (number in listOf("CM-001001-1", "CM-001001-2")) {
            screen.onNodeWithContentDescription("Copy $number").performScrollTo().performClick()
            screen.waitUntil { copied() == number }
        }
        sees("Order number copied")
    }

    private fun copied(): String? {
        val board = ApplicationProvider.getApplicationContext<Context>().getSystemService(ClipboardManager::class.java)
        return board.primaryClip?.getItemAt(0)?.text?.toString()
    }

    @Test
    fun `nothing is sent before the address is right, and each field says what it needs`() {
        buyNow()
        type("Mobile number", "014567890")
        tap("Continue")
        sees("Enter a 10-digit mobile number starting with 9")
        sees("Choose a district")
        sees("Add your ward number.")
        assertTrue(fake.asked.none { it.startsWith("/checkout") })
        type("Mobile number", "9812345678")
        seesNot("Enter a 10-digit mobile number starting with 9")
    }

    @Test
    fun `a district is found by a part of its name`() {
        buyNow()
        reach("Choose district")
        tap("Choose district")
        type("Find a district", "lalit")
        seesNot("Kathmandu")
        type("Find a district", "xyz")
        sees("No district has this name.")
        type("Find a district", "KATH")
        tap("Kathmandu")
        seesNot("Find a district")
        sees("Kathmandu")
    }

    @Test
    fun `back from the last look leads to the address, still filled in`() {
        buyNow()
        typeAddress()
        tap("Continue")
        sees("Place order")
        screen.onNodeWithContentDescription("Back").performClick()
        sees("1. Delivery address")
        sees("Sita Rai")
    }

    @Test
    fun `a buyer's own address is chosen, and signing in on the way brings it`() {
        fake.till.addresses += listOf(home("a1", "Hari", default = false), home("a2", "Asha Rai", default = true))
        buyNow()
        tap("Sign in to use saved addresses")
        type("Email address", "asha@example.com")
        type("Password", "right-words")
        screen.onNodeWithText("Continue").assertDoesNotExist()
        tap("Sign in")
        sees("Default address")
        tap("Continue")
        sees("Place order")
        tap("Place order")
        sees("Thank you!")
        assertEquals("a2", fake.till.orders.single().second.addressId)
    }

    @Test
    fun `the address that was chosen stays chosen when Android closes the app, not the usual one`() {
        fake.till.addresses += listOf(home("a1", "Hari", default = false), home("a2", "Asha Rai", default = true))
        signedIn()
        buyNow()
        tap("Hari · 9812345678")
        closedByAndroid()
        tap("Continue")
        tap("Place order")
        sees("Thank you!")
        assertEquals("a1", fake.till.orders.single().second.addressId)
    }

    @Test
    fun `a new address for this order only stays that too`() {
        fake.till.addresses += home("a2", "Asha Rai", default = true)
        signedIn()
        buyNow()
        tap("Deliver to a new address")
        typeAddress()
        tap("Save this address to my account")
        closedByAndroid()
        tap("Continue")
        tap("Place order")
        sees("Thank you!")
        assertEquals("Sita Rai", fake.till.orders.single().second.address?.recipientName)
        assertEquals(listOf("a2"), fake.till.addresses.map { it.id })
    }

    @Test
    fun `a new price is shown before it is ordered`() {
        buyNow()
        typeAddress()
        tap("Continue")
        sees("Rs. 1,690")
        fake.till.fee = 15_000
        tap("Place order")
        sees("Prices or delivery fees changed")
        sees("Rs. 1,740")
        tap("Place order")
        sees("Thank you!")
        val (first, second) = fake.till.orders
        assertEquals(listOf(169_000L, 174_000L), listOf(first.second.expectedTotalPaisa, second.second.expectedTotalPaisa))
        assertNotEquals("another price is another order", first.first, second.first)
    }

    @Test
    fun `a second try without an answer can't order twice`() {
        buyNow()
        typeAddress()
        tap("Continue")
        sees("Place order")
        fake.till.lost = 1
        tap("Place order")
        sees("Something went wrong")
        tap("Place order")
        sees("Thank you!")
        val keys = fake.till.orders.map { it.first }
        assertEquals(2, keys.size)
        assertEquals(1, keys.distinct().size)
    }

    private fun connected() {
        fake.instead.clear()
        screen.runOnIdle { shop.net.lost() }
        screen.runOnIdle { shop.net.back() }
    }

    /** The keys of all orders that left the phone, also of those that got no answer. */
    private fun sentKeys() = generateSequence { fake.server.takeRequest(0, TimeUnit.MILLISECONDS) }
        .filter { it.url.encodedPath.endsWith("/checkout") }.map { it.headers["Idempotency-Key"] }.toList()

    @Test
    fun `that the server can't be reached is only said until it can`() {
        lastLook()
        cutOff()
        tap("Place order")
        sees("Cannot reach the server")
        connected()
        seesNot("Cannot reach the server")
        assertEquals("nothing is ordered by itself", 0, fake.till.orders.size)
        tap("Place order")
        sees("Thank you!")
        val keys = sentKeys()
        assertTrue("$keys", keys.size > 1)
        assertEquals("the same order", 1, keys.distinct().size)
    }

    @Test
    fun `what the shop said no to is still said when the connection is back`() {
        lastLook()
        fake.instead["/checkout"] = { refusal(409, "insufficient_stock") }
        tap("Place order")
        sees("Not enough stock")
        connected()
        later(300)
        sees("Not enough stock")
    }

    @Test
    fun `a code that does not work says why, and one that works lowers the price`() {
        buyNow()
        typeAddress()
        tap("Continue")
        type("Coupon code", "TIHAR")
        tap("Apply")
        sees("That code has expired.")
        type("Coupon code", "DASHAIN")
        tap("Apply")
        sees("DASHAIN applied. You save Rs. 100.")
        sees("Rs. 1,590")
        tap("Place order")
        sees("Thank you!")
        assertEquals("DASHAIN", fake.till.orders.single().second.couponCode)
    }

    @Test
    fun `collecting from a counter is cheaper`() {
        buyNow()
        typeAddress()
        tap("Continue")
        reach("Collect from a pickup point")
        tap("Collect from a pickup point")
        sees("Choose a pickup point")
        screen.onNodeWithText("Place order").assertIsNotEnabled() // or it would go to the door
        reach("New Road counter")
        tap("New Road counter")
        sees("Rs. 1,640")
        tap("Place order")
        sees("Thank you!")
        assertEquals("p1", fake.till.orders.single().second.pickupPointId)
    }

    @Test
    fun `a gift takes its message along`() {
        buyNow()
        typeAddress()
        tap("Continue")
        reach("This is a gift")
        tap("This is a gift")
        type("Gift message", "Happy Dashain!")
        tap("Place order")
        sees("Thank you!")
        val order = fake.till.orders.single().second
        assertEquals(true to "Happy Dashain!", order.gift to order.giftMessage)
    }

    @Test
    fun `an order that needs a deposit says so and can't be placed`() {
        fake.till.cash = PaymentOption("cod", false, "deposit_unavailable", 50_000, listOf("guest_checkout"))
        buyNow()
        typeAddress()
        tap("Continue")
        reach("Needs an online deposit, not available yet")
        sees("Checking out as a guest")
        screen.onNodeWithText("Place order").assertIsNotEnabled()
    }
}
