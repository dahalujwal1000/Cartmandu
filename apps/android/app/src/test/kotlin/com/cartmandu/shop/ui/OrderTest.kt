package com.cartmandu.shop.ui

import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performClick
import com.cartmandu.shop.LATER
import com.cartmandu.shop.data.CancelOrder
import com.cartmandu.shop.data.DoorProblemReport
import com.cartmandu.shop.data.IssueReport
import com.cartmandu.shop.data.NotBoughtAgain
import com.cartmandu.shop.data.OrderDetail
import com.cartmandu.shop.order
import com.cartmandu.shop.refusal
import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class OrderTest : ScreenTest() {
    private val orders get() = fake.till.placed

    private fun open(vararg history: String, change: OrderDetail.() -> OrderDetail = { this }) {
        orders.all += order("1001", *history, change = change)
        signedIn()
        start("/orders/1001")
        sees("Order CM-001001-1")
    }

    private fun atTheDoor(change: OrderDetail.() -> OrderDetail = { this }) =
        open("PLACED", "COD_PENDING", "SHIPPED", "DELIVERED_AWAITING_OTP") {
            copy(deliveryCodeOnPage = true, deliveryCodeExpiresAt = LATER).change()
        }

    @Test
    fun `shows how far it is, when it comes, what it costs and where it goes`() {
        open("PLACED", "COD_PENDING", "SHIPPED") { copy(deliveryCodeOnPage = true) }
        screen.onNodeWithContentDescription("Done: Placed").assertExists()
        screen.onNodeWithContentDescription("Now: Shipped").assertExists()
        screen.onNodeWithContentDescription("Next: At your door").assertExists()
        sees("Expected ")
        sees("Pay Rs. 1,690 in cash when it arrives.")
        sees("When the rider arrives, your code appears on this page.")
        reach("Size: EU 41")
        reach("Rs. 100")
        reach("Asha Rai · 9812345678")
        reach("Landmark: Near the campus")
        reach("History")
    }

    @Test
    fun `a late order says so, and that it can still be cancelled`() {
        open("PLACED", "COD_PENDING") {
            val yesterday = LocalDate.now().minusDays(2).toString()
            copy(earliestDate = yesterday, latestDate = yesterday)
        }
        sees("This order is late.")
        sees("You can still cancel it.")
    }

    @Test
    fun `cancels after a question, with the reason`() {
        open("PLACED", "COD_PENDING")
        tap("Cancel order")
        tap("Keep order")
        seesNot("Cancel this order?")
        tap("Cancel order")
        type("Reason (optional)", " Ordered twice ")
        tap("Yes, cancel it")
        sees("Order cancelled.")
        sees("This order was cancelled before any money was taken.")
        assertEquals(listOf(Triple("/orders/1001/cancel", "cancel-1001", CancelOrder("Ordered twice"))), orders.sent)
        seesNot("Cancel order")
    }

    @Test
    fun `an order that has left can't be cancelled any more, and the page shows it`() {
        open("PLACED", "COD_PENDING")
        fake.instead["/orders/1001/cancel"] = { refusal(409, "transition_guard_failed") }
        tap("Cancel order")
        tap("Yes, cancel it")
        sees("This order can no longer be cancelled.")
    }

    @Test
    fun `the code comes when the buyer asks for it, and goes when the rider wants a new one`() {
        atTheDoor()
        sees("Your rider is at the door")
        sees("Then pay Rs. 1,690 in cash")
        assertEquals(0, fake.asked.count { it.endsWith("/delivery-code") })
        tap("Show my code")
        sees("482913")
        sees("Your delivery code")
        orders.change("1001") { copy(deliveryCodeExpiresAt = LATER) }
        seesNot("482913")
        sees("Show my code")
    }

    @Test
    fun `a code whose time is over is not offered`() {
        atTheDoor { copy(deliveryCodeExpiresAt = "2026-12-01T06:00:00Z") }
        sees("This code has expired.")
        seesNot("Show my code")
    }

    @Test
    fun `where codes come by message the page says so`() {
        atTheDoor { copy(deliveryCodeOnPage = false) }
        sees("give them the 6-digit code we sent to your phone")
    }

    @Test
    fun `gives back a parcel that is not right, and takes that back`() {
        atTheDoor()
        tap("Something is wrong")
        sees("Your code stops working and the rider takes the parcel back.")
        tap("Give the parcel back")
        sees("Choose what went wrong.")
        tap("It arrived damaged")
        type("What do you see? (optional)", "The sole is torn")
        tap("Give the parcel back")
        sees("Give the parcel back to the rider")
        sees("Don't pay the rider.")
        assertEquals(DoorProblemReport("damaged", "The sole is torn"), orders.sent.single().third)
        tap("It is fine after all")
        sees("Your rider is at the door")
    }

    @Test
    fun `the page follows the order by itself`() {
        atTheDoor()
        sees("Your rider is at the door")
        orders.change("1001") { with(orders) { moved("COMPLETED") } }
        sees("Delivery confirmed with your code.")
    }

    @Test
    fun `no answer in between leaves the order on the screen`() {
        atTheDoor()
        tap("Show my code")
        sees("482913")
        val before = fake.asked.count { it == "/orders/1001" }
        fake.instead["/orders/1001"] = { refusal(500, "internal") }
        until("two more tries") { fake.asked.count { it == "/orders/1001" } >= before + 2 }
        sees("482913")
    }

    @Test
    fun `asks for a return with a reason`() {
        open("PLACED", "COD_PENDING", "SHIPPED", "DELIVERED_AWAITING_OTP", "COMPLETED") {
            copy(canReturn = true, canReport = true, returnUntil = "2026-12-31T06:00:00Z")
        }
        reach("You can return or report a problem until")
        tap("Return this order")
        tap("Something else")
        tap("Request return")
        sees("Describe the problem in a few words.")
        type("Tell the seller more", "It does not fit me")
        tap("Request return")
        sees("Return requested. The seller will arrange collection")
        assertEquals("/orders/1001/return", orders.sent.single().first)
        assertEquals(IssueReport("other", "It does not fit me"), orders.sent.single().third)
    }

    @Test
    fun `a return window that has closed is said in words`() {
        open("PLACED", "COD_PENDING", "COMPLETED") { copy(canReturn = true) }
        fake.instead["/orders/1001/return"] = { refusal(409, "transition_guard_failed") }
        tap("Return this order")
        tap("Wrong item")
        tap("Request return")
        sees("The return window for this order has closed.")
    }

    @Test
    fun `buys the same again`() {
        open("PLACED", "COD_PENDING", "COMPLETED")
        tap("Buy again")
        sees("Added 2 items from order CM-001001-1 at today's prices.")
        sees("Your cart")
    }

    @Test
    fun `says what can't be bought again`() {
        orders.missing = listOf(NotBoughtAgain("Goldstar 032 Shoes", null, "out_of_stock"))
        open("PLACED", "COD_PENDING", "CANCELLED")
        tap("Buy again")
        sees("Goldstar 032 Shoes: out of stock")
        screen.onNodeWithContentDescription("Back").assertIsEnabled()
    }

    @Test
    fun `an order of somebody else is not found`() {
        signedIn()
        start("/orders/9999")
        sees("We could not find that order.")
        tap("All orders")
        sees("My orders")
        assertNull(orders.sent.firstOrNull())
    }

    /** A session ends after 30 days without a visit, and the link still leads here. */
    @Test
    fun `an order in an account opens after signing in`() {
        orders.inAccount = true
        orders.all += order("1001", "PLACED", "COD_PENDING")
        start("/orders/1001")
        sees("We could not find that order.")
        tap("Sign in")
        type("Email address", "asha@example.com")
        type("Password", "right-words")
        tap("Sign in")
        sees("Order CM-001001-1")
        sees("Pay Rs. 1,690 in cash when it arrives.")
    }
}
