package com.cartmandu.shop.ui.orders

import com.cartmandu.shop.data.Issue
import com.cartmandu.shop.data.OrderEvent
import com.cartmandu.shop.data.Refund
import com.cartmandu.shop.issue
import com.cartmandu.shop.order
import com.cartmandu.shop.rules.Language
import com.cartmandu.shop.texts.testTexts
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class OrderWordsTest {
    private val t = testTexts(Language.EN)

    private fun event(status: String, by: String, reason: String? = null) = OrderEvent(status, "2026-12-24T06:15:00Z", by, reason)

    @Test
    fun `codes become words, and what a person wrote stays`() {
        assertEquals("Items missing", reasonText("missing_items", "buyer", t))
        assertEquals("it is sold out", reasonText("out_of_stock", "seller", t))
        assertEquals("not sent in time", reasonText("not_sent_in_time", "system", t))
        assertEquals("The roof leaks", reasonText("The roof leaks", "seller", t))
        assertEquals("Checked by phone", reasonText("Checked by phone", "admin", t))
    }

    @Test
    fun `a rider's reason has a code and maybe more`() {
        assertEquals("nobody was there", reasonText("not_home", "rider", t))
        assertEquals("nobody was there: rang twice: no answer", reasonText("not_home: rang twice: no answer", "rider", t))
        assertEquals("the parcel was not right: Wrong item", reasonText("problem_found: wrong_item", "rider", t))
        assertEquals("Flat tyre: tomorrow", reasonText("Flat tyre: tomorrow", "rider", t))
    }

    @Test
    fun `says why an order was not sent, but not to buyers who cancelled it themselves`() {
        fun why(vararg events: OrderEvent) = whyNotSent(order("1", "CANCELLED") { copy(events = events.toList()) }, t)
        assertEquals(
            "The seller could not send this order: The roof leaks.",
            why(event("PLACED", "buyer"), event("CANCELLED", "seller", "The roof leaks.")),
        )
        assertEquals("The seller did not send this order in time.", why(event("CANCELLED", "system", "not_sent_in_time")))
        assertNull(why(event("CANCELLED", "system", "payment_timeout")))
        assertNull(why(event("CANCELLED", "buyer", "Ordered twice")))
        assertNull(why(event("COMPLETED", "rider"), event("REFUNDED", "seller", "damaged")))
    }

    @Test
    fun `says where the money is`() {
        fun money(status: String, refund: Refund? = null) = moneyBack(order("1", status) { copy(refund = refund) }, t)
        assertEquals("This order was cancelled before any money was taken.", money("CANCELLED"))
        assertEquals("Your payment is refunded to you.", money("REFUNDED"))
        assertEquals("Rs. 1,690 was refunded to your eSewa account.", money("REFUNDED", Refund("sent", 169_000, "esewa")))
        for (state in listOf("processing", "manual", "failed")) {
            assertEquals(false, "{{" in money("CANCELLED", Refund(state, 169_000, "khalti")))
        }
    }

    @Test
    fun `says whose turn it is with a return, and what was decided`() {
        val asked = event("RETURN_REQUESTED", "buyer", "damaged")
        fun stands(issue: Issue, vararg later: OrderEvent) =
            whereItStands(issue, listOf(event("COMPLETED", "rider"), asked) + later, t)
        val waiting = issue("return").copy(answerBy = "2026-12-30")
        assertEquals("Return requested. The seller answers by Wed 30 Dec.", stands(waiting))
        assertEquals(
            "The seller takes it back. You get your money once they have it, by Wed 30 Dec.",
            stands(waiting.copy(acceptedAt = "2026-12-28T06:00:00Z")),
        )
        assertEquals(true, stands(waiting.copy(late = true)).startsWith("The seller did not answer by Wed 30 Dec."))
        assertEquals("Your return was accepted. You get your money back.", stands(waiting, event("REFUNDED", "seller")))
        assertEquals(
            "Your return was refused. Reason: It was worn",
            stands(waiting, event("COMPLETED", "seller", "It was worn")),
        )
        assertEquals(true, stands(waiting, event("DISPUTED", "seller")).startsWith("The seller asked Cartmandu to decide"))
        assertEquals("Sent to Cartmandu. We will look at it and reply here.", stands(issue("problem")))
    }
}
