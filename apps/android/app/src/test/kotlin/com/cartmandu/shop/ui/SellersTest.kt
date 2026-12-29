package com.cartmandu.shop.ui

import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isSelectable
import com.cartmandu.shop.data.DeliveryEstimate
import com.cartmandu.shop.refusal
import java.util.concurrent.CountDownLatch
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

private const val PAGE = "/products/goldstar-032?variant=v-41"
private const val ASHA = "Asha Store"
private const val BINA = "Bina Traders"

/** The sellers of a product next to each other: who brings it when, for what, and who takes cash. */
class SellersTest : ScreenTest() {
    private fun open(district: String?) {
        shop.prefs.district = district
        start(PAGE)
        scrollTo("Compare 2 sellers")
        scrollTo(BINA)
    }

    /** All words of the row that is tapped to buy from this seller. */
    private fun row(seller: String): String {
        val rows = screen.onAllNodes(isSelectable() and hasText(seller, substring = true)).fetchSemanticsNodes()
        return rows.single().config[SemanticsProperties.Text].joinToString(" ") { it.text }
    }

    private fun rowSays(seller: String, words: String) = until("$seller: $words, not ${row(seller)}") { words in row(seller) }

    @Test
    fun `each one says when it comes to the chosen district, and whether cash is taken there`() {
        fake.terms = { _, offer ->
            val slow = offer.endsWith("asha")
            DeliveryEstimate(offer, if (slow) 5 else 1, if (slow) 8 else 2, feePaisa = 5_000, codAvailable = !slow)
        }
        open("Kathmandu")
        rowSays(ASHA, "Delivery in 5–8 days · No cash on delivery")
        rowSays(BINA, "Delivery in 1–2 days · Cash on delivery")
    }

    @Test
    fun `before a district is chosen the days are named as those near the seller`() {
        open(null)
        rowSays(ASHA, "2–4 days near the seller · Cash on delivery")
    }

    @Test
    fun `while the shop is asked, and when it can't answer, no seller promises anything`() {
        val answer = CountDownLatch(1)
        fake.heldTerms = { answer }
        open("Kathmandu")
        rowSays(ASHA, "Checking days, fee and cash on delivery")
        assertTrue(row(ASHA), "days ·" !in row(ASHA))
        fake.instead["/delivery/estimate"] = { refusal(500, "internal_error") }
        fake.heldTerms = { null }
        screen.runOnIdle { shop.prefs.district = "Lalitpur" }
        answer.countDown()
        rowSays(BINA, "Days, fee and cash on delivery are not known yet")
    }

    @Test
    fun `who has nothing left stands last, without days or cash`() {
        val variants = fake.detail.variants.map { v ->
            v.copy(offers = v.offers.map { if (it.sellerName == ASHA) it.copy(stock = 0) else it })
        }
        fake.detail = fake.detail.copy(variants = variants)
        open("Kathmandu")
        rowSays(BINA, "Cash on delivery")
        assertTrue(row(ASHA), "Delivery in" !in row(ASHA) && "Cash" !in row(ASHA))
        val names = screen.onAllNodes(isSelectable() and hasText("Rs.", substring = true)).fetchSemanticsNodes()
            .sortedBy { it.positionInRoot.y }
            .map { node -> node.config[SemanticsProperties.Text].first().text }
            .filter { it == ASHA || it == BINA }
        assertEquals(listOf(BINA, ASHA), names)
    }
}
