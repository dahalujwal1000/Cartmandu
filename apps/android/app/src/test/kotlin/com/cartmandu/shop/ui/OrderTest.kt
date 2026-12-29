package com.cartmandu.shop.ui

import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performSemanticsAction
import com.cartmandu.shop.LATER
import com.cartmandu.shop.data.CancelOrder
import com.cartmandu.shop.data.DoorProblemReport
import com.cartmandu.shop.data.ExpectedDays
import com.cartmandu.shop.data.IssueReport
import com.cartmandu.shop.data.NotBoughtAgain
import com.cartmandu.shop.data.OrderDetail
import com.cartmandu.shop.data.ShopAnswer
import com.cartmandu.shop.issue
import com.cartmandu.shop.order
import com.cartmandu.shop.privatePhoto
import com.cartmandu.shop.refusal
import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class OrderTest : ScreenTest() {
    override val picksPhotos = true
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
    fun `its number can be copied`() {
        open("PLACED", "COD_PENDING")
        tap("Copy CM-001001-1")
        sees("Order number copied")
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

    private val today = LocalDate.now()

    private fun OrderDetail.promisedBy(latest: LocalDate, now: ExpectedDays? = null) =
        copy(earliestDate = today.toString(), latestDate = latest.toString(), shipBy = today.toString(), expectedNow = now)

    private val byTomorrow = ExpectedDays(today.toString(), today.plusDays(1).toString())

    @Test
    fun `an order that may leave on the day it was promised for says that it then comes later`() {
        open("PLACED", "COD_PENDING") { promisedBy(today) }
        sees("If it leaves only then, it also comes later.")
        sees("Expected ")
    }

    @Test
    fun `there is no such word when there is time for the road`() {
        open("PLACED", "COD_PENDING") { promisedBy(today.plusDays(2)) }
        sees("to send it.")
        seesNot("it also comes later")
    }

    @Test
    fun `an order that has not left in time has new days`() {
        open("PLACED", "COD_PENDING") { promisedBy(today, byTomorrow) }
        sees("Now expected ")
        sees("It has not left yet, so it comes later than planned.")
        seesNot("it also comes later")
    }

    @Test
    fun `an order that came back is not said to be waiting for the first time`() {
        open("PLACED", "COD_PENDING", "SHIPPED", "FAILED_DELIVERY") { promisedBy(today, byTomorrow) }
        sees("Now expected ")
        sees("It has to be sent again, so it comes later than planned.")
        seesNot("It has not left yet")
    }

    @Test
    fun `an order that left too late has new days`() {
        open("PLACED", "COD_PENDING", "SHIPPED") { promisedBy(today, byTomorrow).copy(shipBy = null) }
        sees("Now expected ")
        sees("It left later than planned.")
    }

    @Test
    fun `a late order says when it comes after all`() {
        open("PLACED", "COD_PENDING", "SHIPPED") { promisedBy(today.minusDays(1), byTomorrow).copy(shipBy = null) }
        sees("This order is late.")
        sees("Now expected ")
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

    /** Also for a guest: only the phone they ordered with has their order. */
    private fun openReturn(guest: Boolean = false) {
        val change: OrderDetail.() -> OrderDetail = { copy(canReturn = true) }
        if (guest) {
            orders.all += order("1001", "PLACED", "COD_PENDING", "COMPLETED", change = change)
            start("/orders/1001")
        } else {
            open("PLACED", "COD_PENDING", "COMPLETED", change = change)
        }
        tap("Return this order")
        tap("Wrong item")
    }

    private fun seesPhoto(number: Int) = until("photo $number") {
        screen.onAllNodesWithContentDescription("Photo $number").fetchSemanticsNodes().isNotEmpty()
    }

    @Test
    fun `photos of the problem go along with a return`() {
        openReturn()
        sees("Only the seller and Cartmandu see them.")
        photos.pick("box.jpg", "sole.jpg")
        tap("Add photos")
        seesPhoto(2)
        tap("Request return")
        sees("Return requested. The seller will arrange collection")
        assertEquals(listOf("image/jpeg box.jpg", "image/jpeg sole.jpg"), orders.photos)
        assertEquals(IssueReport("wrong_item", "", listOf("photo-1", "photo-2")), orders.sent.single().third)
    }

    @Test
    fun `a guest can add photos too, and take one out again`() {
        openReturn(guest = true)
        photos.pick("box.jpg", "sole.jpg")
        tap("Add photos")
        seesPhoto(2)
        sees("Add photos") // both are there, and one more can be
        screen.onNodeWithContentDescription("Remove photo 1").performScrollTo().performClick()
        tap("Request return")
        sees("Return requested.")
        assertEquals(IssueReport("wrong_item", "", listOf("photo-2")), orders.sent.single().third)
    }

    @Test
    fun `nothing is sent while a photo is still on its way`() {
        openReturn()
        val slow = fake.hold("/orders/1001/photos")
        photos.pick("box.jpg")
        tap("Add photos")
        sees("Uploading…")
        screen.onNodeWithText("Request return").assertIsNotEnabled()
        slow.countDown()
        tap("Request return")
        sees("Return requested.")
        assertEquals(IssueReport("wrong_item", "", listOf("photo-1")), orders.sent.single().third)
    }

    @Test
    fun `three photos are the most`() {
        openReturn()
        photos.pick("a.jpg", "b.jpg", "c.jpg", "d.jpg")
        tap("Add photos")
        sees("You can add at most 3 photos.")
        seesPhoto(3)
        seesNot("Add photos")
        until("three photos sent") { orders.photos.size == 3 }
    }

    @Test
    fun `says why a photo can't be sent, and keeps the others`() {
        openReturn()
        photos.pick("box.jpg", "letter.txt")
        tap("Add photos")
        sees("Choose a JPEG, PNG or WebP photo.")
        seesPhoto(1)
        fake.instead["/orders/1001/photos"] = { refusal(409, "not_in_dispute") }
        photos.pick("sole.jpg")
        tap("Add photos")
        sees("Photos can no longer be added to this order.")
        tap("Request return")
        sees("Return requested.")
        assertEquals(IssueReport("wrong_item", "", listOf("photo-1")), orders.sent.single().third)
    }

    @Test
    fun `photos that are there already stay when Android closes the app`() {
        openReturn()
        photos.pick("box.jpg", "sole.jpg")
        tap("Add photos")
        seesPhoto(2)
        sees("Add photos") // both are there
        closedByAndroid()
        seesPhoto(2)
        until("the shop's own picture, for the phone's photo is no longer lent") {
            fake.asked.any { it.endsWith("/photo-1/640.webp") }
        }
        tap("Request return")
        sees("Return requested.")
        assertEquals(IssueReport("wrong_item", "", listOf("photo-1", "photo-2")), orders.sent.single().third)
    }

    @Test
    fun `a sheet that was closed keeps no photos`() {
        openReturn()
        photos.pick("box.jpg")
        tap("Add photos")
        seesPhoto(1)
        screen.onNode(SemanticsMatcher.keyIsDefined(SemanticsActions.Dismiss)).performSemanticsAction(SemanticsActions.Dismiss)
        tap("Return this order")
        later(200)
        screen.onAllNodesWithContentDescription("Photo 1").assertCountEquals(0)
    }

    @Test
    fun `shows what was sent, and the seller's side of it`() {
        open("PLACED", "COD_PENDING", "COMPLETED", "RETURN_REQUESTED") {
            val answer = ShopAnswer("The sole was fine when we sent it", listOf(privatePhoto("s1")), "2026-12-27T06:15:00Z")
            val sent = issue("return", "damaged", "The sole is open", "b1", "b2")
            copy(issues = listOf(sent.copy(acceptedAt = "2026-12-26T09:00:00Z", acceptNote = "A rider comes on Sunday", answer = answer)))
        }
        reach("It arrived damaged")
        reach("The sole is open")
        reach("A rider comes on Sunday")
        reach("The seller's side")
        reach("The sole was fine when we sent it")
        screen.onNodeWithContentDescription("Seller's photo 1").assertExists()
        screen.onNodeWithContentDescription("Buyer's photo 2").performScrollTo().performClick()
        screen.onNodeWithContentDescription("Photo 2 of 2").assertExists()
        screen.onNodeWithContentDescription("Close photos").performClick()
        until("the photo closed") { screen.onAllNodesWithContentDescription("Photo 2 of 2").fetchSemanticsNodes().isEmpty() }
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
