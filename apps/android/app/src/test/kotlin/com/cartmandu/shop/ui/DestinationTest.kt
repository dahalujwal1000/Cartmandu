package com.cartmandu.shop.ui

import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performClick
import com.cartmandu.shop.data.PickupPoint
import com.cartmandu.shop.refusal
import java.util.concurrent.CountDownLatch
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

private const val PRICE = "/checkout/quote"

/** The order goes to where the screen says, whatever became of the question for its price. The counters cost as
 *  much as the door here: the server can't notice a mix-up by the total. */
class DestinationTest : TillTest() {
    init {
        fake.till.saving = 0
        fake.till.points += PickupPoint("p2", "Pulchowk counter", "Lalitpur", "Pulchowk 3", "9-17", "9800000002")
    }

    private fun placeOrder() = screen.onNode(hasText("Place order") and hasClickAction())

    private fun canOrder() = SemanticsProperties.Disabled !in placeOrder().fetchSemanticsNode().config

    /** What the order says about its place: a counter, or null for the door. */
    private fun ordered(): String? {
        tap("Place order")
        sees("Thank you!")
        return fake.till.orders.single().second.pickupPointId
    }

    private fun atTheCounter() {
        lastLook()
        collectAt("New Road counter")
        until("the counter's price") { fake.asked.count { it == PRICE } == 2 && canOrder() }
    }

    private fun noPrices() {
        fake.instead[PRICE] = { refusal(500, "internal_error") }
    }

    private fun pricesAgain() {
        fake.instead.remove(PRICE)
    }

    @Test
    fun `back to the door without a price can't be ordered, and goes to the door after a second try`() {
        atTheCounter()
        noPrices()

        tap("Deliver to the address")

        sees("Something went wrong")
        placeOrder().assertIsNotEnabled()
        pricesAgain()
        placeOrder().assertIsNotEnabled()
        tap("Try again")
        assertEquals(null, ordered())
    }

    @Test
    fun `to a counter without a price can't be ordered, and goes there after a second try`() {
        lastLook()
        noPrices()

        collectAt("New Road counter")

        sees("Something went wrong")
        placeOrder().assertIsNotEnabled()
        pricesAgain()
        tap("Try again")
        assertEquals("p1", ordered())
    }

    @Test
    fun `another counter without a price can't be ordered, and the first one is still there to choose`() {
        atTheCounter()
        noPrices()

        tap("Show 1 in other districts")
        tap("Pulchowk counter")

        sees("Something went wrong")
        placeOrder().assertIsNotEnabled()
        pricesAgain()
        reach("New Road counter")
        tap("New Road counter")
        assertEquals("p1", ordered())
    }

    @Test
    fun `when the internet is back, the price of the last choice comes by itself`() {
        atTheCounter()
        cutOff()
        tap("Deliver to the address")
        sees("Cannot reach the server")
        placeOrder().assertIsNotEnabled()

        fake.instead.clear()
        screen.runOnIdle { shop.net.back() }

        until("a price again") { canOrder() }
        assertEquals(null, ordered())
    }

    @Test
    fun `while the new price is on its way nothing can be ordered`() {
        atTheCounter()
        val gate = CountDownLatch(1)
        fake.till.heldBack = { gate }

        tap("Deliver to the address")

        until("the question for the price") { fake.asked.count { it == PRICE } == 3 }
        placeOrder().assertIsNotEnabled()
        gate.countDown()
        until("a price again") { canOrder() }
        assertEquals(null, ordered())
    }

    @Test
    fun `a late answer about a code doesn't bring the old place back`() {
        atTheCounter()
        val gate = CountDownLatch(1)
        fake.till.heldBack = { asked -> gate.takeIf { asked.couponCode != null } }
        type("Coupon code", "DASHAIN")
        tap("Apply")
        until("the question about the code") { fake.asked.count { it == PRICE } == 3 }

        reach("Deliver to the address")
        tap("Deliver to the address")
        until("the price for the door") { fake.asked.count { it == PRICE } == 4 }
        gate.countDown()
        later(300)

        placeOrder().assertIsEnabled()
        assertEquals(null, ordered())
        assertTrue("its price went with it", fake.till.orders.single().second.couponCode == null)
    }

    @Test
    fun `the amounts for the old place are gone at once`() {
        fake.till.saving = 5_000
        atTheCounter()
        sees("Rs. 1,640")
        noPrices()

        tap("Deliver to the address")

        sees("Something went wrong")
        seesNot("Rs. 1,640")
        pricesAgain()
        tap("Try again")
        sees("Rs. 1,690")
    }

    @Test
    fun `a price that comes after Back doesn't open the last look again`() {
        atTheCounter()
        val gate = CountDownLatch(1)
        fake.till.heldBack = { gate }
        tap("Deliver to the address")
        until("the question for the price") { fake.asked.count { it == PRICE } == 3 }

        screen.onNodeWithContentDescription("Back").performClick()
        sees("1. Delivery address")
        gate.countDown()
        later(300)

        sees("1. Delivery address")
    }

    @Test
    fun `another address tapped while the price is on its way is the one that counts`() {
        fake.till.addresses += listOf(home("a1", "Hari", default = true), home("a2", "Asha Rai", default = false))
        signedIn()
        buyNow()
        val gate = CountDownLatch(1)
        fake.till.heldBack = { gate }
        tap("Continue")
        until("the question for the price") { PRICE in fake.asked }

        tap("Asha Rai · 9812345678")
        gate.countDown()
        later(300)
        sees("1. Delivery address")
        tap("Continue")

        ordered()
        assertEquals("a2", fake.till.orders.single().second.addressId)
    }
}
