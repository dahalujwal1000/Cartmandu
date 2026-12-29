package com.cartmandu.shop.ui

import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import com.cartmandu.shop.order
import com.cartmandu.shop.rules.OrderStatus
import org.junit.Test

/** What a buyer has typed and not sent yet. Android may close the app while they look something up
 *  elsewhere, such as the code that was just sent to them. */
class HalfTypedTest : ScreenTest() {
    private fun signingIn() {
        start()
        tap("Account")
        tap("Sign in")
    }

    @Test
    fun `the next person at the phone gets nothing of it`() {
        repeat(2) { fake.till.placed.all += order("${101 + it}", OrderStatus.DELIVERED) }
        signedIn()
        start("/orders")
        type("Order number, seller or product", "secret present")
        shop.session.leave()
        until("signed out") { shop.session.user == null }
        signedIn()
        sees("CM-00101-1")
        closedByAndroid()
        sees("CM-00101-1")
        seesNot("secret present")
    }

    @Test
    fun `filters that are only half chosen are still there`() {
        start("/products")
        tap("Filters")
        type("Min price (Rs.)", "500")
        tap("20% or more")
        closedByAndroid()
        sees("500")
        tap("Show results")
        until("both asked for") { fake.asked.any { "min_price=50000" in it && "min_discount=20" in it } }
    }

    @Test
    fun `a new account keeps what was typed, but not the password`() {
        signingIn()
        tap("Create an account")
        type("Full name", "Asha Rai")
        type("Email address", "asha@example.com")
        type("Password", "a few unrelated words")
        closedByAndroid()
        sees("Asha Rai")
        sees("asha@example.com")
        tap("Create account")
        sees("Use 8 to 128 characters")
    }

    @Test
    fun `who has gone to read the code comes back to the field for it`() {
        signingIn()
        tap("Mobile number")
        type("Mobile number", "9800000009")
        tap("Send code")
        sees("Enter the 6-digit code")
        closedByAndroid()
        type("Enter the 6-digit code", "123456")
        sees("has no account yet")
    }

    @Test
    fun `a search that is half typed is still there`() {
        start()
        screen.onNode(hasContentDescription("Search Cartmandu", substring = true)).performClick()
        sees("Shop by category")
        screen.onNode(hasSetTextAction()).performTextInput("golds")
        closedByAndroid()
        screen.onNode(hasSetTextAction() and hasText("golds")).assertExists()
    }

    @Test
    fun `the reason for cancelling an order is still there`() {
        fake.till.placed.all += order("101", OrderStatus.PLACED)
        signedIn()
        start("/orders/101")
        reach("Cancel order")
        tap("Cancel order")
        type("Reason (optional)", "Found it nearer")
        closedByAndroid()
        sees("Found it nearer")
    }

    @Test
    fun `a new name for the account is still there`() {
        signedIn()
        start()
        tap("Account")
        tap("Personal details")
        type("Full name", "Asha Rai Shrestha")
        closedByAndroid()
        sees("Asha Rai Shrestha")
    }
}
