package com.cartmandu.shop.ui

import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isEnabled
import androidx.compose.ui.test.onNodeWithText
import com.cartmandu.shop.refusal
import java.util.concurrent.CountDownLatch
import org.junit.Assert.assertEquals
import org.junit.Test

private const val PAGE = "/products/goldstar-032?variant=v-41"
private const val NEAR = "Delivery in 1–2 days · Rs. 50 delivery · Cash on delivery"
private const val FAR_AWAY = "Delivery in 5–8 days · Rs. 350 delivery · No cash on delivery"

/** What delivery to the chosen district is like, on the page of a product. */
class DeliveryTest : ScreenTest() {
    private fun open(district: String?) {
        shop.prefs.district = district
        start(PAGE)
        sees("Goldstar 032 Shoes")
    }

    private fun deliverTo(district: String) {
        scrollTo("Deliver to")
        tap("Deliver to")
        tap(district)
        seesNot("Find a district")
    }

    private fun buyNow() = screen.onNodeWithText("Buy now")

    private fun backOnline() {
        fake.instead.clear()
        screen.runOnIdle { shop.net.back() }
    }

    @Test
    fun `a district chosen without internet shows nothing of the one before, and its own terms later`() {
        open("Kathmandu")
        deliverTo("Lalitpur")
        scrollTo(NEAR)
        cutOffUntil("offline") { shop.net.offline }
        deliverTo("Dolpa")
        sees("Dolpa")
        seesNot("1–2 days")
        assertEquals("the seller's own days hold near the seller only", emptyList<String>(), texts("2–4 days"))
        assertEquals("and so does the price", emptyList<String>(), texts("Rs. 1,640") + texts("Rs. 1,690"))
        buyNow().assertIsNotEnabled()
        backOnline()
        sees(FAR_AWAY)
        sees("Rs. 1,940")
    }

    @Test
    fun `nobody buys before the delivery to the chosen district is known`() {
        val answer = CountDownLatch(1)
        fake.heldTerms = { answer }
        open("Kathmandu")
        sees("Best offer from")
        screen.onNodeWithText("Add to cart").assertIsEnabled()
        buyNow().assertIsNotEnabled()
        sees("Checking delivery to Kathmandu")
        answer.countDown()
        scrollTo(NEAR)
        seesNot("Checking delivery")
        until("ready to buy") { screen.onAllNodes(hasText("Buy now") and isEnabled()).fetchSemanticsNodes().isNotEmpty() }
    }

    @Test
    fun `a product that takes a while says what is being asked, and its buttons stay where they are`() {
        val answer = fake.hold("/products/goldstar-032")
        shop.prefs.district = "Kathmandu"
        start(PAGE)
        sees("Checking price, delivery and stock")
        val place = buyNow().fetchSemanticsNode().positionInRoot
        buyNow().assertIsNotEnabled()
        screen.onNodeWithText("Add to cart").assertIsNotEnabled()
        answer.countDown()
        scrollTo(NEAR)
        seesNot("Checking price")
        assertEquals(place, buyNow().fetchSemanticsNode().positionInRoot)
    }

    @Test
    fun `a late answer for the district before changes nothing`() {
        val late = CountDownLatch(1)
        fake.heldTerms = { district -> late.takeIf { district == "Lalitpur" } }
        open("Kathmandu")
        deliverTo("Lalitpur")
        deliverTo("Dolpa")
        sees(FAR_AWAY)
        late.countDown()
        later(300)
        sees(FAR_AWAY)
        seesNot("1–2 days")
    }

    @Test
    fun `a district chosen on another page counts here as well`() {
        open("Kathmandu")
        scrollTo(NEAR)
        screen.runOnIdle { shop.prefs.district = "Dolpa" }
        sees(FAR_AWAY)
        seesNot("1–2 days")
    }

    @Test
    fun `when only the delivery can't be checked it says so, and a tap asks again`() {
        fake.instead["/delivery/estimate"] = { refusal(500, "internal_error") }
        open("Kathmandu")
        sees("Delivery to Kathmandu can't be checked right now")
        buyNow().assertIsNotEnabled()
        fake.instead.clear()
        screen.onNode(hasText("Try again") and hasClickAction()).assertIsEnabled()
        tap("Try again")
        scrollTo(NEAR)
        seesNot("can't be checked")
    }

    @Test
    fun `the terms of the last time are shown, and nobody buys on them`() {
        open("Kathmandu")
        scrollTo(NEAR)
        val answer = CountDownLatch(1)
        fake.heldTerms = { answer }
        reopen(PAGE)
        scrollTo(NEAR)
        buyNow().assertIsNotEnabled()
        answer.countDown()
        until("ready to buy") { screen.onAllNodes(hasText("Buy now") and isEnabled()).fetchSemanticsNodes().isNotEmpty() }
    }

    @Test
    fun `it is known for all offers, also when there are more than the shop answers about at once`() {
        val some = fake.detail.variants.last()
        val more = List(70) { i -> some.copy(id = "more-$i", offers = List(2) { some.offers.first().copy(id = "more-$i-$it") }) }
        fake.detail = fake.detail.copy(variants = more + fake.detail.variants)
        open("Kathmandu")
        scrollTo(NEAR)
        until("ready to buy") { screen.onAllNodes(hasText("Buy now") and isEnabled()).fetchSemanticsNodes().isNotEmpty() }
    }

    @Test
    fun `before a district is chosen the days are those near the seller`() {
        open(null)
        scrollTo("2–4 days near the seller")
        seesNot("Delivery in 2–4 days ·")
        buyNow().assertIsEnabled()
    }
}
