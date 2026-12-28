package com.cartmandu.shop.ui

import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import com.cartmandu.shop.data.StartTalk
import com.cartmandu.shop.message
import com.cartmandu.shop.order
import com.cartmandu.shop.refusal
import com.cartmandu.shop.talk
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Messages between a buyer and the shops. */
class TalkTest : ScreenTest() {
    private val talks get() = fake.talks

    @Test
    fun `asks the seller about a product, from the product's page`() {
        signedIn()
        start("/products/goldstar-032")
        scrollTo("Message Asha Store")
        tap("Message Asha Store")
        sees("About Goldstar 032 Shoes")
        sees("No messages yet. Say hello.")
        assertEquals(StartTalk(sellerId = "asha", productSlug = "goldstar-032"), talks.started.single())
        type("Your message", " Do they fit wide feet? ")
        tap("Send")
        sees("Do they fit wide feet?")
        seesNot("No messages yet. Say hello.")
        assertEquals("Do they fit wide feet?", talks.messages.single().body)
        screen.onNodeWithText("Send").assertIsNotEnabled()
    }

    @Test
    fun `an order and a shop have a conversation of their own`() {
        fake.till.placed.all += order("1001", "PLACED", "SHIPPED")
        signedIn()
        start("/orders/1001")
        reach("Message Asha Store")
        tap("Message Asha Store")
        sees("About order CM-001001-1")
        assertEquals(StartTalk(orderId = "1001"), talks.started.single())
        follow("/shops/asha-store")
        sees("Message Asha Store")
        tap("Message Asha Store")
        sees("About the shop")
        assertEquals(StartTalk(sellerId = "asha"), talks.started.last())
    }

    @Test
    fun `a visitor signs in first`() {
        start("/shops/asha-store")
        tap("Message Asha Store")
        sees("Sign in")
        assertTrue(talks.started.isEmpty())
    }

    @Test
    fun `the account says how many are new, and the list which`() {
        talks.all += talk("t-1") {
            copy(orderId = "1001", orderNumber = "CM-001001-1", lastMessage = "It is on its way.", lastMessageAt = SOME_DAY, unread = 2)
        }
        talks.messages += message("m-1", "It is on its way.")
        signedIn()
        start()
        tap("Account")
        sees("2 new")
        tap("Messages")
        sees("Asha Store")
        sees("About order CM-001001-1")
        sees("2 unread")
        tap("Asha Store")
        sees("It is on its way.")
        screen.onNodeWithContentDescription("Back").performClick()
        seesNot("2 unread")
        screen.onNodeWithContentDescription("Back").performClick()
        seesNot("2 new")
    }

    @Test
    fun `an answer comes in while the page is open`() {
        talks.all += talk("t-1")
        talks.messages += message("m-1", "Hello?", mine = true)
        talks.pollSeconds = 1
        signedIn()
        start("/messages/t-1")
        sees("Hello?")
        talks.messages += message("m-2", "Good morning! How can I help?")
        sees("Good morning! How can I help?")
    }

    @Test
    fun `says what was hidden and what was removed, and reports a message`() {
        talks.all += talk("t-1")
        talks.messages += message("m-1", "") { copy(removed = true) }
        talks.messages += message("m-2", "Pay me outside, please.")
        signedIn()
        start("/messages/t-1")
        sees("Removed by Cartmandu")
        type("Your message", "Call 9812345678")
        tap("Send")
        sees("Call •••")
        sees("Contact details were hidden.")
        assertEquals("only what others wrote can be reported", 1, texts("Report this message").size)
        tap("Report this message")
        type("What is wrong?", "Wants money outside")
        tap("Send report")
        sees("Reported. Cartmandu will look at it.")
        assertEquals("m-2" to "Wants money outside", talks.reports.single())
    }

    @Test
    fun `what was typed stays when it can't be sent`() {
        talks.all += talk("t-1")
        signedIn()
        start("/messages/t-1")
        fake.instead["/chat/threads/t-1/messages"] = { refusal(429, "rate_limited") }
        type("Your message", "Is it new?")
        tap("Send")
        sees("Too many changes at once. Wait a moment and try again.")
        sees("Is it new?")
    }

    @Test
    fun `a short note does not lie on the field for writing`() {
        talks.all += talk("t-1")
        signedIn()
        start("/products/goldstar-032?variant=v-41")
        tap("Add to cart")
        sees("Added to your cart.")
        follow("/messages/t-1")
        sees("No messages yet. Say hello.")
        later(400)
        val note = screen.onNodeWithText("Added to your cart.").fetchSemanticsNode().boundsInRoot
        val field = screen.onNodeWithText("Your message").fetchSemanticsNode().boundsInRoot
        assertTrue("$note above $field", note.bottom <= field.top)
    }

    @Test
    fun `a conversation of somebody else is not found`() {
        signedIn()
        start("/messages/t-9")
        sees("This conversation was not found.")
        screen.onNodeWithContentDescription("Back").assertExists()
    }

    private companion object {
        const val SOME_DAY = "2026-12-26T06:15:00Z"
    }
}
