package com.cartmandu.shop.ui

import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import com.cartmandu.shop.data.Unread
import com.cartmandu.shop.json
import com.cartmandu.shop.refusal
import java.time.Instant
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class NewsTest : ScreenTest() {
    private val account get() = fake.account

    private fun startNews() {
        signedIn()
        start("/notifications")
        sees("Notifications")
    }

    private fun seesBadge(words: String) = until("the number on the tab") {
        screen.onAllNodesWithContentDescription(words).fetchSemanticsNodes().isNotEmpty()
    }

    @Test
    fun `the tab says how many are new, and the list shows them by day`() {
        account.tell("buyer.order_shipped", Instant.now().toString())
        account.tell("buyer.order_confirmed", "2026-11-03T04:00:00Z") { copy(read = true) }
        signedIn()
        start()
        seesBadge("Notifications, 1 unread")
        tap("Account")
        tap("Notifications")
        sees("Order CM-002001-1 is on its way.")
        sees("Today")
        sees("Tue 3 Nov")
        sees("Order CM-002002-1 is confirmed.")
    }

    @Test
    fun `a tap opens the order and counts as read`() {
        account.tell("buyer.order_confirmed") { copy(orderId = "o1", orderNumber = "CM-001001-1") }
        startNews()
        tap("Order CM-001001-1 is confirmed. The seller is preparing it.")
        until("the order") { fake.asked.any { it == "/orders/o1" } }
        until("read") { account.sent.contains("POST /notifications/n1/read") }
        assertEquals(0, shop.news.unread)
    }

    @Test
    fun `a cheaper product opens that product`() {
        account.tell("buyer.price_drop") {
            copy(orderId = null, orderNumber = null, productSlug = "goldstar-032", productName = "Goldstar 032 Shoes", pricePaisa = 150_000)
        }
        startNews()
        tap("Goldstar 032 Shoes is now Rs. 1,500, cheaper than before.")
        sees("Asha Store")
    }

    @Test
    fun `all of them can be marked as read at once`() {
        repeat(3) { account.tell("buyer.order_confirmed") }
        startNews()
        tap("Mark all as read")
        seesNot("Mark all as read")
        until("sent") { account.sent.contains("POST /notifications/read") }
        assertEquals(0, shop.news.unread)
    }

    @Test
    fun `when the shop refuses, they stay new and it says so`() {
        account.tell("buyer.order_confirmed")
        startNews()
        sees("Mark all as read")
        fake.instead["/notifications/read"] = { refusal(429, "rate_limited") }
        tap("Mark all as read")
        sees("Too many changes")
        assertEquals(1, shop.news.unread)
        screen.onNodeWithText("Mark all as read").assertExists()
    }

    @Test
    fun `older ones come when the end is near`() {
        repeat(25) { account.tell("buyer.order_confirmed") }
        startNews()
        scrollTo("CM-0020025-1")
        assertTrue(fake.asked.contains("/notifications?offset=20"))
    }

    @Test
    fun `without news it says so, and a guest is asked to sign in`() {
        start("/notifications")
        sees("Updates about your orders, and the alerts you asked for.")
        tap("Sign in")
        sees("Forgot password?")
        screen.runOnIdle { nav.popBackStack() }
        signedIn()
        sees("Nothing yet. Order updates will appear here.")
    }

    @Test
    fun `a slow old answer does not count over a newer one`() {
        signedIn()
        start()
        until("the first number") { "/notifications/unread" in fake.asked }
        val asked = AtomicInteger()
        fake.instead["/notifications/unread"] = {
            val nth = asked.incrementAndGet()
            json(Unread(nth)).newBuilder().apply { if (nth == 1) headersDelay(1, TimeUnit.SECONDS) }.build()
        }
        screen.runOnIdle { shop.news.look() }
        until("asked once") { asked.get() == 1 }
        screen.runOnIdle { shop.news.look() }
        until("the newer number") { shop.news.unread == 2 }
        later(1_500)
        assertEquals(2, shop.news.unread)
    }
}
