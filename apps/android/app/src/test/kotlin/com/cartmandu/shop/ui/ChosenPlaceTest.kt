package com.cartmandu.shop.ui

import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasText
import com.cartmandu.shop.data.PickupPoint
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test

/** The district that a buyer has chosen in the shop is where they want it. Nothing changes that without a word. */
class ChosenPlaceTest : TillTest() {
    private val order get() = fake.till.orders.single().second

    /** Their usual address is in Kathmandu, where delivery costs more here than in Lalitpur. */
    @Before
    fun atHome() {
        fake.till.addresses += home("a1", "Sita Rai", default = true)
        fake.till.feeTo = { if (it == "Lalitpur") 5_000 else 12_000 }
    }

    private fun orderIt() {
        tap("Place order")
        sees("CM-001001")
    }

    @Test
    fun `the usual address somewhere else is not taken before the buyer says so, and then both places are named`() {
        shop.prefs.district = "Lalitpur"
        signedIn()
        buyNow()
        sees("You chose delivery to Lalitpur, but your saved addresses are somewhere else")
        screen.onNode(hasText("Continue") and hasClickAction()).assertIsNotEnabled()
        tap("Sita Rai · 9812345678")
        seesNot("your saved addresses are somewhere else")
        tap("Continue")
        sees("This goes to Kathmandu. You had chosen Lalitpur. Delivery costs Rs. 120 instead of Rs. 50.")
        orderIt()
        assertEquals("a1", order.addressId)
        assertEquals("the shop still shows what the buyer chose there", "Lalitpur", shop.prefs.district)
    }

    @Test
    fun `an address in the chosen district comes before the usual one`() {
        fake.till.addresses += home("a2", "Hari Rai", default = false).copy(district = "Lalitpur")
        shop.prefs.district = "Lalitpur"
        signedIn()
        buyNow()
        sees("Hari Rai")
        tap("Continue")
        sees("Place order")
        assertEquals(emptyList<String>(), texts("You had chosen"))
        orderIt()
        assertEquals("a2", order.addressId)
    }

    @Test
    fun `a new address starts in the chosen district`() {
        shop.prefs.district = "Lalitpur"
        signedIn()
        buyNow()
        sees("your saved addresses are somewhere else")
        assertEquals("nothing to type before that is chosen", emptyList<String>(), texts("Recipient's name"))
        tap("Deliver to a new address")
        sees("Recipient's name")
        reach("Lalitpur")
        type("Municipality / Rural municipality", "Godawari")
        type("Nearest landmark (optional)", "By the bridge")
        tap("Continue")
        sees("Place order")
        orderIt()
        assertEquals("Lalitpur", fake.till.addresses.last().district)
        assertEquals(fake.till.addresses.last().id, order.addressId)
    }

    @Test
    fun `what a guest has typed stays the place after signing in`() {
        buyNow()
        typeAddress("Lalitpur")
        signedIn()
        sees("Deliver to a new address")
        sees("Kathmandu Metropolitan City")
        tap("Continue")
        sees("Place order")
        orderIt()
        assertEquals("Lalitpur", fake.till.addresses.last().district)
        assertEquals(fake.till.addresses.last().id, order.addressId)
    }

    @Test
    fun `another place with the same fee is named as well`() {
        fake.till.feeTo = { 5_000 }
        shop.prefs.district = "Lalitpur"
        signedIn()
        buyNow()
        tap("Sita Rai · 9812345678")
        tap("Continue")
        sees("This goes to Kathmandu. You had chosen Lalitpur. Delivery costs the same.")
    }

    @Test
    fun `a counter in another district is named, not the address of who collects it`() {
        fake.till.points += PickupPoint("p2", "Patan counter", "Lalitpur", "Mangal Bazar", "9-17", "9800000002")
        shop.prefs.district = "Kathmandu"
        signedIn()
        buyNow()
        tap("Continue")
        sees("Place order")
        assertEquals(emptyList<String>(), texts("You had chosen"))
        tap("Collect from a pickup point")
        tap("Show 1 in other districts")
        tap("Patan counter")
        sees("This goes to Lalitpur. You had chosen Kathmandu.")
    }

    @Test
    fun `who only collects it needs no address there`() {
        shop.prefs.district = "Dolpa"
        signedIn()
        start("/products/goldstar-032?variant=v-41")
        tap("Collect from a pickup point")
        sees("1. Delivery address")
        tap("Continue")
        sees("New Road counter")
    }
}
