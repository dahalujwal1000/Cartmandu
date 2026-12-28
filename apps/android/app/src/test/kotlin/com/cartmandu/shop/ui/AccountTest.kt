package com.cartmandu.shop.ui

import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isToggleable
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import com.cartmandu.shop.data.NewsSetting
import com.cartmandu.shop.refusal
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class AccountTest : ScreenTest() {
    private val account get() = fake.account

    private fun open(page: String) {
        signedIn()
        start()
        tap("Account")
        tap(page)
    }

    private fun switch(words: String): SemanticsNodeInteraction {
        sees(words)
        return screen.onNode(hasText(words) and isToggleable()).performScrollTo()
    }

    private fun isOn(kind: String) = account.settings.items.first { it.kind == kind }.outsideApp

    @Test
    fun `the name and the number can be changed`() {
        open("Personal details")
        type("Full name", "  Asha   Rai Shrestha ")
        type("Mobile number", "+977 980-111 2222")
        tap("Save changes")
        sees("Saved.")
        sees("Hi, Asha Rai Shrestha")
        sees("9801112222")
        assertEquals("Asha Rai Shrestha", shop.session.user?.fullName)
    }

    @Test
    fun `an empty number is taken out, a wrong one is not sent`() {
        open("Personal details")
        type("Full name", "A")
        type("Mobile number", "98123")
        tap("Save changes")
        sees("Enter a name of at least 2 characters.")
        sees("Enter a 10-digit mobile number starting with 9.")
        assertEquals(emptyList<String>(), account.sent.toList())
        type("Full name", "Asha Rai")
        type("Mobile number", "")
        tap("Save changes")
        sees("Hi, Asha Rai")
        assertTrue(account.sent.single().contains("\"clear_phone\":true"))
        seesNot("9812345678")
    }

    @Test
    fun `a new password needs the old one`() {
        open("Password & security")
        type("Current password", "wrong-words")
        type("New password", "short")
        tap("Update password")
        sees("Use at least 8 characters.")
        assertEquals(emptyList<String>(), account.sent.toList())
        type("New password", "a few unrelated words")
        tap("Update password")
        sees("That is not your current password.")
        type("Current password", "right-words")
        tap("Update password")
        sees("Password changed. Other devices are signed out.")
        sees("Hi, Asha Rai")
    }

    @Test
    fun `switches count at once and are sent one after the other`() {
        open("Notification settings")
        switch("Order updates by email").assertIsOn().performClick()
        switch("Order updates by email").assertIsOff()
        switch("Wishlist price drops").assertIsOn().performClick().assertIsOff()
        until("both sent") { !isOn("order_shipped") && !isOn("order_confirmed") && !isOn("price_drop") }
        assertTrue("another group stays", isOn("return_accepted"))
        switch("Text me order updates").assertIsOn().performClick()
        until("no texts") { !account.settings.smsUpdates }
        switch("Text me order updates").assertIsOff()
        tap("Choose individual alerts")
        switch("Order on its way").assertIsOff().performClick()
        until("only this one") { isOn("order_shipped") && !isOn("order_confirmed") }
        switch("Order updates by email").assertIsOff()
    }

    @Test
    fun `a switch goes back when the shop refuses`() {
        open("Notification settings")
        switch("Wishlist price drops").assertIsOn()
        fake.instead["/auth/me/notifications"] = { refusal(429, "rate_limited") }
        switch("Wishlist price drops").performClick()
        sees("Too many changes at once.")
        switch("Wishlist price drops").assertIsOn()
        assertTrue(isOn("price_drop"))
    }

    @Test
    fun `without a number there are no texts, and without an email the texts take its place`() {
        account.settings = account.settings.copy(items = listOf(NewsSetting("order_shipped", true)), hasPhone = false)
        open("Notification settings")
        sees("Add a contact number to get texts.")
        tap("Add a contact number to get texts.")
        sees("Your name and number appear on orders and delivery slips.")
    }

    @Test
    fun `what the app does not have is on the website, and a guest can find an order`() {
        start()
        tap("Account")
        seesNot("Messages")
        tap("Find an order by its number")
        sees("Order number")
    }

    @Test
    fun `help, the promise and the version have a page of their own`() {
        start()
        tap("Account")
        sees("Help and about this app")
        for (words in listOf("Contact", "Privacy", "Version", "Demo with sample data")) seesNot(words)
        tap("Help and about this app")
        for (words in listOf("Sellers are paid after", "Contact", "Privacy", "Version", "Demo with sample data")) reach(words)
        screen.onNodeWithContentDescription("Back").performClick()
        sees("Find an order by its number")
    }

    @Test
    fun `shows the licences of what is in the app`() {
        start()
        tap("Account")
        tap("Help and about this app")
        tap("Licences")
        tap("Hind")
        sees("SIL OPEN FONT LICENSE")
    }
}
