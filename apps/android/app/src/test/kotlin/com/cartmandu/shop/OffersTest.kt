package com.cartmandu.shop

import com.cartmandu.shop.data.Offer
import com.cartmandu.shop.data.Variant
import com.cartmandu.shop.rules.delivered
import com.cartmandu.shop.rules.dependsOnChoice
import com.cartmandu.shop.rules.inSize
import com.cartmandu.shop.rules.pickOffers
import com.cartmandu.shop.rules.priceTicks
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

private fun offer(id: String, seller: String, price: Long, stock: Int = 5) = Offer(
    id = id, sellerId = seller, sellerName = seller, pricePaisa = price, deliveryFeePaisa = 0,
    stock = stock, deliveryDaysMin = 1, deliveryDaysMax = 3,
)

private fun size(name: String, vararg offers: Offer) =
    Variant(name, "SKU $name", mapOf("size" to JsonPrimitive(name)), offers.toList())

class OffersTest {
    private val small = size("S", offer("s-asha", "asha", 900), offer("s-bina", "bina", 800))
    private val large = size("L", offer("l-asha", "asha", 700), offer("l-bina", "bina", 950, stock = 0))
    private val sizes = listOf(small, large)

    private fun pick(chosen: Variant?, linked: String?) = pickOffers(sizes, chosen, linked) { delivered(it) }

    @Test
    fun `before a size is chosen every seller stands once, with the best of their sizes`() {
        val picked = pick(chosen = null, linked = null)
        assertEquals(listOf("l-asha", "s-bina"), picked.offers.map { it.id })
        assertEquals("l-asha", picked.best?.id)
    }

    @Test
    fun `a chosen size shows its own offers`() {
        assertEquals(listOf("s-bina", "s-asha"), pick(small, null).offers.map { it.id })
    }

    @Test
    fun `the seller of a tapped sale card stays, also in another size`() {
        assertEquals("s-asha", pick(small, linked = "l-asha").best?.id)
        assertEquals("asha", pick(null, linked = "s-asha").best?.sellerId)
    }

    @Test
    fun `a seller without this size makes place for the best other one, and the page can say so`() {
        val picked = pick(large, linked = "s-bina")
        assertNull(picked.requested)
        assertEquals("l-asha", picked.best?.id)
        assertEquals("bina", picked.linked?.sellerId)
    }

    @Test
    fun `nothing to buy when everything is sold out`() {
        val gone = listOf(size("S", offer("a", "asha", 900, stock = 0)))
        assertNull(pickOffers(gone, gone.single(), null) { delivered(it) }.best)
    }

    @Test
    fun `the price says from only when another size costs something else`() {
        assertTrue(dependsOnChoice(sizes) { delivered(it) })
        assertFalse(dependsOnChoice(listOf(small, size("M", offer("m", "asha", 800)))) { delivered(it) })
    }

    @Test
    fun `a size from a search is chosen only when somebody has it`() {
        assertEquals(small, inSize(sizes, "S"))
        assertNull(inSize(sizes, "XL"))
        assertNull(inSize(sizes, null))
    }

    @Test
    fun `the price chart has the same round steps as on the website`() {
        for (example in Project.json("tests/shared/shopRules.json").list("priceAxis")) {
            val prices = example.list("prices").map { it.jsonPrimitive.long }
            assertEquals(example.list("ticks").map { it.jsonPrimitive.long }, priceTicks(prices))
        }
    }
}
