package com.cartmandu.shop.ui

import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasText
import com.cartmandu.shop.data.Glimpse
import com.cartmandu.shop.order
import mockwebserver3.MockResponse
import mockwebserver3.SocketEffect
import org.junit.Assert.assertEquals
import org.junit.Test

private const val STRIP = "You're offline"

class OfflineTest : ScreenTest() {
    /** The shop can't be reached any more, like in a lift. */
    private fun cutOff() {
        fake.instead["/"] = { MockResponse.Builder().onResponseStart(SocketEffect.CloseSocket()).build() }
    }

    private fun connected() {
        fake.instead.clear()
        screen.runOnIdle { shop.net.back() }
    }

    private fun withAnOrder() {
        fake.till.placed.all += order("1001", "PLACED", "COD_PENDING", "SHIPPED")
        signedIn()
        start("/orders")
        sees("CM-001001-1")
    }

    private fun button(words: String) = screen.onNode(hasText(words) and hasClickAction())

    @Test
    fun `a product that was opened before can be read, and not bought`() {
        start("/products/goldstar-032")
        sees("Goldstar 032 Shoes")
        button("Add to cart").assertIsEnabled()

        cutOff()
        reopen("/products/goldstar-032")

        sees(STRIP)
        sees("Goldstar 032 Shoes")
        button("Add to cart").assertIsNotEnabled()
        button("Buy now").assertIsNotEnabled()
    }

    @Test
    fun `home can be read, also after looking at a product`() {
        start()
        sees("Khukuri")
        shop.prefs.looked(Glimpse("goldstar-032", "goldstar-032"))

        cutOff()
        openShop()

        sees(STRIP)
        sees("Khukuri")
    }

    @Test
    fun `what was never opened says so, and comes by itself when the internet is back`() {
        cutOff()
        start("/products/goldstar-032")
        sees(STRIP)
        sees("This page did not load")

        connected()

        sees("Goldstar 032 Shoes")
        seesNot(STRIP)
        button("Add to cart").assertIsEnabled()
    }

    @Test
    fun `an old page is loaded again when the internet is back`() {
        withAnOrder()
        cutOff()
        screen.runOnIdle { shop.net.lost() }
        sees(STRIP)
        sees("CM-001001-1")
        val asked = fake.asked.count { it.startsWith("/orders?") }

        connected()

        until("the orders asked for again") { fake.asked.count { it.startsWith("/orders?") } > asked }
        seesNot(STRIP)
    }

    @Test
    fun `an order can be read without internet until its buyer signs out`() {
        withAnOrder()
        cutOff()
        reopen("/orders")
        sees("CM-001001-1")

        screen.runOnIdle { shop.session.leave() }

        until("signed out") { shop.session.user == null }
        seesNot("CM-001001-1")
        assertEquals(0, shop.shelf.size)
    }
}
