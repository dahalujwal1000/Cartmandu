package com.cartmandu.shop.ui

import com.cartmandu.shop.data.OrderDetail
import com.cartmandu.shop.order
import com.cartmandu.shop.refusal
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** The receipt and the gift slip of an order, in the app instead of in a browser that asks for a password. */
class PaperTest : ScreenTest() {
    private fun open(vararg history: String, change: OrderDetail.() -> OrderDetail = { this }) {
        fake.till.placed.all += order("1001", *history, change = change)
        start("/orders/1001")
        sees("Order CM-001001-1")
    }

    private fun OrderDetail.present(message: String?) = copy(isGift = true, giftMessage = message)

    @Test
    fun `shows the receipt and prints it`() {
        signedIn()
        open("PLACED", "COD_PENDING")
        reach("Receipt (print or PDF)")
        tap("Receipt (print or PDF)")
        sees("Not a tax invoice.")
        sees("PAN/VAT no. 600000001 (sample)")
        sees("Rs. 1,590 × 1")
        reach("Includes VAT 13%")
        sees("Rs. 194.42")
        reach("Print or save as PDF")
        tap("Print or save as PDF")
        val (name, page) = printer.printed.single()
        assertEquals("Cartmandu CM-001001-1", name)
        for (words in listOf("Goldstar 032 Shoes", "Size: EU 41", "Rs. 1,690", "Asha Store")) assertTrue(words, words in page)
    }

    @Test
    fun `a guest gets the receipt too`() {
        open("PLACED", "COD_PENDING")
        reach("Receipt (print or PDF)")
        tap("Receipt (print or PDF)")
        sees("Receipt for a demo order")
    }

    @Test
    fun `nothing was paid for a cancelled order, so it has no receipt`() {
        open("PLACED", "COD_PENDING", "CANCELLED")
        reach("History")
        seesNot("Receipt (print or PDF)")
    }

    @Test
    fun `the slip for a present shows no price, and a message can't change the page`() {
        open("PLACED", "COD_PENDING") { present("Happy Tihar! <script>alert(1)</script> & love") }
        reach("Print gift slip")
        tap("Print gift slip")
        sees("A gift for you")
        sees("<script>alert(1)</script>")
        seesNot("Rs. ")
        tap("Print or save as PDF")
        val page = printer.printed.single().second
        assertTrue("&lt;script&gt;alert(1)&lt;/script&gt; &amp; love" in page)
        assertFalse("<script" in page)
        assertFalse("Rs. " in page)
        assertTrue("1 piece" in page)
    }

    @Test
    fun `says when the phone can't print`() {
        printer.there = false
        open("PLACED", "COD_PENDING")
        reach("Receipt (print or PDF)")
        tap("Receipt (print or PDF)")
        tap("Print or save as PDF")
        sees("This phone can't print or save a PDF.")
    }

    @Test
    fun `a receipt that doesn't load can be asked for again`() {
        open("PLACED", "COD_PENDING")
        fake.instead["/orders/1001/receipt"] = { refusal(500, "server_error") }
        reach("Receipt (print or PDF)")
        tap("Receipt (print or PDF)")
        sees("Try again")
        fake.instead.clear()
        tap("Try again")
        sees("Receipt for a demo order")
    }
}
