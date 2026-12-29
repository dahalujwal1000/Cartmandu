package com.cartmandu.shop.ui

import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isSelectable
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performClick
import com.cartmandu.shop.LATER
import com.cartmandu.shop.data.OrderDetail
import com.cartmandu.shop.order
import org.junit.Assert.assertEquals
import org.junit.Test

/** An order that the buyer collects: nobody comes to a door, and no word may say so (ADR 0035). */
class PickupOrderTest : TillTest() {
    private val orders get() = fake.till.placed
    private val counter = "New Road counter"

    private fun collected(vararg history: String, change: OrderDetail.() -> OrderDetail = { this }) {
        orders.all += order("1001", *history) {
            copy(address = address.copy(pickupPoint = fake.till.points.first()), deliveryCodeOnPage = true).change()
        }
    }

    private fun open(vararg history: String, change: OrderDetail.() -> OrderDetail = { this }) {
        collected(*history, change = change)
        signedIn()
        start("/orders/1001")
        sees("Order CM-001001-1")
    }

    private fun atTheCounter(change: OrderDetail.() -> OrderDetail = { this }) =
        open("PLACED", "COD_PENDING", "SHIPPED", "DELIVERED_AWAITING_OTP") { copy(deliveryCodeExpiresAt = LATER).change() }

    private fun nobodyComesToTheDoor() {
        for (word in listOf("rider", "Rider", "door", "pay on delivery")) assertEquals(word, emptyList<String>(), texts(word))
        screen.onNodeWithContentDescription("At your door", substring = true).assertDoesNotExist()
    }

    @Test
    fun `on its way it says when it is at the counter, and that the buyer pays and gets the code there`() {
        open("PLACED", "COD_PENDING", "SHIPPED")
        screen.onNodeWithContentDescription("Next: Ready for collection").assertExists()
        sees("Expected at the counter ")
        sees("Pay Rs. 1,690 in cash when you collect it.")
        sees("When the parcel is at the counter, your code appears on this page.")
        sees("Confirmed · pay when you collect")
        nobodyComesToTheDoor()
    }

    @Test
    fun `where it is collected comes before who collects it`() {
        open("PLACED", "COD_PENDING")
        reach("Collect from")
        sees(counter)
        sees("New Road 5, Kathmandu")
        sees("Open 10-18")
        sees("Nothing is brought to this address.")
        seesNot("Delivering to")
        nobodyComesToTheDoor()
    }

    @Test
    fun `at the counter it leads with where, how to check it, and what to pay`() {
        atTheCounter()
        sees("Your parcel is ready for collection")
        assertEquals("the badge and the history", 2, texts("Ready for collection").size)
        assertEquals("beside the code and further down", 2, texts(counter).size)
        sees("Open the parcel at the counter and check it first:")
        sees("Then pay Rs. 1,690 in cash")
        nobodyComesToTheDoor()
        tap("Show my code")
        sees("482913")
    }

    @Test
    fun `a parcel that is not right goes back at the counter`() {
        atTheCounter()
        tap("Something is wrong")
        sees("the parcel goes back to the seller")
        tap("Wrong item")
        tap("Give the parcel back")
        sees("Give the parcel back at the counter")
        sees("Don't pay at the counter.")
        nobodyComesToTheDoor()
    }

    @Test
    fun `somebody else who collects a gift opens it there`() {
        atTheCounter { copy(isGift = true) }
        sees("Asha Rai opens the parcel at the counter and checks it first:")
        sees("send Asha Rai your 6-digit code to give at the counter")
        nobodyComesToTheDoor()
    }

    @Test
    fun `a new code is asked for at the counter`() {
        atTheCounter { copy(deliveryCodeExpiresAt = "2026-01-01T00:00:00Z") }
        sees("Ask at the counter for a new one")
        nobodyComesToTheDoor()
    }

    @Test
    fun `after ordering the buyer knows which counter, and what happens there`() {
        lastLook()
        collectAt(counter)
        sees("Rs. 1,640")
        tap("Place order")
        sees("Thank you!")
        sees("Pay in cash when you collect it.")
        sees("We tell you when the parcel is at the counter")
        sees("Collect from: $counter")
        sees("Expected at the counter ")
        nobodyComesToTheDoor()
    }

    @Test
    fun `in the list it is ready for collection`() {
        collected("PLACED", "COD_PENDING", "SHIPPED", "DELIVERED_AWAITING_OTP")
        signedIn()
        start("/orders")
        sees("Ready for collection")
        nobodyComesToTheDoor()
    }

    @Test
    fun `whoever finds it by its number reads the same`() {
        collected("PLACED", "COD_PENDING", "SHIPPED", "DELIVERED_AWAITING_OTP")
        start("/track")
        find()
        sees("Ready for collection")
        sees("The parcel is there. The delivery code is not shown here")
        nobodyComesToTheDoor()
    }

    @Test
    fun `an older server doesn't say how it is handed over, and the app doesn't guess`() {
        orders.saysPickup = false
        collected("PLACED", "COD_PENDING", "SHIPPED", "DELIVERED_AWAITING_OTP")
        orders.all += order("1002", "PLACED", "COD_PENDING", "SHIPPED")
        orders.all += order("1003", "PLACED", "COD_PENDING", "SHIPPED")
        signedIn()
        start("/track")
        find()
        sees("Arrived · waiting for your code")
        screen.onNodeWithContentDescription("Now: Arrived").assertExists()
        nobodyComesToTheDoor()
        tap("Orders")
        sees("Arrived · waiting for your code")
        tap("More")
        screen.onNode(hasText("Arrived · waiting for your code") and isSelectable()).performClick()
        seesNot("CM-001002-1")
        sees("CM-001001-1")
        nobodyComesToTheDoor()
    }

    private fun find() {
        type("Order number", "CM-001001-1")
        type("Mobile number", "9812345678")
        tap("Find my order")
        sees("Order CM-001001-1")
    }
}
