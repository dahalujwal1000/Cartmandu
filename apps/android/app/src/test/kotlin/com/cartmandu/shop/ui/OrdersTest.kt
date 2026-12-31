package com.cartmandu.shop.ui

import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isSelectable
import androidx.compose.ui.test.isSelected
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performClick
import com.cartmandu.shop.data.PaymentDue
import com.cartmandu.shop.order
import com.cartmandu.shop.refusal
import com.cartmandu.shop.rules.OrderStatus
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.robolectric.Shadows.shadowOf

class OrdersTest : ScreenTest() {
    private val orders get() = fake.till.placed

    private fun threeOrders() {
        orders.all += order("1001", "PLACED", "COD_PENDING", "SHIPPED", "DELIVERED_AWAITING_OTP", "COMPLETED")
        orders.all += order("1002", "PLACED", "COD_PENDING", "SHIPPED")
        orders.all += order("1003", "PLACED", "COD_PENDING", "SHIPPED", "DELIVERED_AWAITING_OTP")
    }

    private fun asked(what: String) = fake.asked.count { it.startsWith(what) }

    @Test
    fun `a new visitor has no orders without asking for them, and can find one by its number`() {
        start()
        tap("Orders")
        sees("No orders on this device")
        sees("Ordered with your account?")
        assertEquals(0, asked("/orders"))
        tap("Find an order by its number")
        sees("For orders placed without an account")
        screen.onNodeWithContentDescription("Back").performClick()
        tap("Start shopping")
        sees("Popular right now")
    }

    @Test
    fun `a rider at the door comes first, then what is on its way`() {
        threeOrders()
        signedIn()
        start()
        tap("Orders")
        sees("My orders")
        sees("Rider at your door")
        sees("On the way")
        val shown = listOf("CM-001003-1", "CM-001002-1", "CM-001001-1")
        assertEquals(shown, texts("CM-00").map { Regex("CM-[0-9-]+").find(it)!!.value })
        tap("Order CM-001002-1")
        sees("Pay Rs. 1,690 in cash when it arrives.")
        screen.onNodeWithContentDescription("Back").performClick()
        sees("My orders")
    }

    @Test
    fun `finds an order by what is typed and by its state`() {
        threeOrders()
        signedIn()
        start("/orders")
        type("Order number, seller or product", "1002")
        seesNot("CM-001003-1")
        sees("CM-001002-1")
        assertEquals("one request, not one for every letter", 1, fake.asked.count { "q=1002" in it })
        type("Order number, seller or product", "")
        sees("CM-001003-1")
        tap("Cancelled")
        sees("Matching orders shown · 0")
        assertTrue(fake.asked.any { "status=CANCELLED" in it })
    }

    @Test
    fun `one tap shows the delivered orders, and one tap all of them`() {
        threeOrders()
        signedIn()
        start("/orders")
        sees("CM-001002-1")
        tap("Delivered")
        seesNot("CM-001002-1")
        sees("CM-001001-1")
        screen.onNode(hasText("Delivered") and hasClickAction() and isSelected()).assertExists()
        tap("All")
        sees("CM-001002-1")
    }

    @Test
    fun `the rarer states are behind one more button, which then says which one it is`() {
        threeOrders()
        signedIn()
        start("/orders")
        sees("CM-001002-1")
        tap("More")
        sees("Order status")
        // Both a rider at the door and a parcel at a counter.
        screen.onNode(hasText("Arrived · waiting for your code") and isSelectable()).performClick()
        seesNot("CM-001002-1")
        sees("CM-001003-1")
        screen.onNode(hasText("Arrived · waiting for your code") and hasClickAction() and isSelected()).assertExists()
        seesNot("More")
    }

    @Test
    fun `an order that goes back is looked at, not tracked`() {
        orders.all += order("1001", "PLACED", "COD_PENDING", "SHIPPED", "DELIVERED_AWAITING_OTP", "COMPLETED", "RETURN_REQUESTED")
        signedIn()
        start("/orders")
        sees("Return requested")
        sees("View order")
        seesNot("Track order")
    }

    @Test
    fun `an order on its way is tracked`() {
        orders.all += order("1001", "PLACED", "COD_PENDING", "SHIPPED")
        signedIn()
        start("/orders")
        sees("Track order")
        seesNot("View order")
    }

    @Test
    fun `an order that waits for its payment says until when, and is paid on the website`() {
        orders.all += order("1001", "PLACED", "PAYMENT_PENDING") {
            copy(paymentMethod = "esewa", paymentDue = PaymentDue("esewa", "2026-12-27T06:45:00Z"))
        }
        signedIn()
        start("/orders")
        sees("Pay with eSewa before 12:30, or the order is cancelled.")
        tap("Order CM-001001-1")
        sees("or the order is cancelled and its items go back in your cart.")
        sees("You sign in there once more.")
        tap("Open the website")
        val page = shadowOf(screen.activity).nextStartedActivity.dataString
        assertEquals("${shop.api.shop}/login?next=%2Forders%2F1001", page)
    }

    @Test
    fun `shows without internet what is the matter, and tries again`() {
        threeOrders()
        signedIn()
        fake.instead["/orders"] = { refusal(500, "internal") }
        start("/orders")
        sees("Something went wrong")
        fake.instead.clear()
        tap("Try again")
        sees("CM-001002-1")
    }

    @Test
    fun `the last person's orders are gone after signing out`() {
        threeOrders()
        signedIn()
        start("/orders")
        tap("Order CM-001002-1")
        sees("Pay Rs. 1,690 in cash when it arrives.")
        orders.all.clear()
        screen.runOnIdle { shop.session.leave() }
        sees("We could not find that order.")
        seesNot("Asha Rai")
        assertFalse(shop.session.known && shop.session.user != null)
    }

    @Test
    fun `a tab that opens where it was left is the marked one`() {
        orders.all += order("1001", "PLACED", "COD_PENDING")
        signedIn()
        start()
        tap("Orders")
        tap("Order CM-001001-1")
        sees("Pay Rs. 1,690 in cash when it arrives.")
        tap("Account")
        sees("Hi, Asha Rai")
        tap("Orders")
        sees("Pay Rs. 1,690 in cash when it arrives.")
        screen.onNode(hasText("Orders") and isSelectable()).assertIsSelected()
    }

    @Test
    fun `finds an order that was placed without an account`() {
        orders.all += order("1001", "PLACED", "COD_PENDING", "SHIPPED", "DELIVERED_AWAITING_OTP")
        start("/track")
        tap("Find my order")
        sees("Enter the order number.")
        sees("Enter the mobile number.")
        type("Order number", " CM-001001-1 ")
        type("Mobile number", "9800000000")
        tap("Find my order")
        sees("No order has this number and mobile number.")
        sees("Were you signed in when you ordered?")
        type("Mobile number", "9812345678")
        tap("Find my order")
        sees("Order CM-001001-1")
        sees("Rider at your door")
        sees("The parcel is there. The delivery code is not shown here")
        reach("Goldstar 032 Shoes")
        sees("If you have signed in there since, sign out first.")
        reach("Here you can only look.")
        reach("Complaints")
        assertEquals(OrderStatus.AT_DOOR, orders.all.single().status)
    }

    @Test
    fun `half an order number is caught before anybody is asked`() {
        orders.all += order("1001", "PLACED", "COD_PENDING", "SHIPPED")
        start("/track")
        type("Mobile number", "9812345678")
        type("Order number", "CM-001001")
        tap("Find my order")
        sees("The last part is missing. Write it like CM-001001-1.")
        type("Order number", "my shoes")
        sees("An order number looks like CM-001001-1.")
        tap("Find my order")
        assertEquals("a slip must not use up the five tries", 0, asked("/orders/lookup"))
        type("Order number", "cm 1001 1")
        seesNot("An order number looks like")
    }

    @Test
    fun `an order that was found is there again, as it is now, when Android has closed the app`() {
        orders.all += order("1001", "PLACED", "COD_PENDING", "SHIPPED")
        start("/track")
        type("Order number", "CM-001001-1")
        type("Mobile number", "9812345678")
        tap("Find my order")
        sees("Order CM-001001-1")
        orders.all[0] = order("1001", "PLACED", "COD_PENDING", "SHIPPED", "DELIVERED_AWAITING_OTP")
        closedByAndroid()
        sees("Order CM-001001-1")
        sees("The parcel is there. The delivery code is not shown here")
    }
}
