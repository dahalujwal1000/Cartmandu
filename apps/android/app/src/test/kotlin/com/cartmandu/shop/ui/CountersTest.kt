package com.cartmandu.shop.ui

import com.cartmandu.shop.data.DeliveryEstimate
import com.cartmandu.shop.data.PickupPoint
import com.cartmandu.shop.refusal
import org.junit.Assert.assertEquals
import org.junit.Test

/** Which counters are nearby, what each of them really costs, and where the order goes once one is chosen. */
class CountersTest : TillTest() {
    private fun counter(name: String, district: String) =
        PickupPoint(name, "$name counter", district, "$name Chowk", "9-17", "9800000002").also(fake.till.points::add)

    /** What delivery to a district costs. */
    private fun costs(fee: (district: String) -> Long) {
        fake.till.feeTo = fee
        fake.terms = { district, offer -> DeliveryEstimate(offer, 1, 2, fee(district), true) }
    }

    private fun counters(district: String = "Kathmandu") {
        buyNow()
        typeAddress(district)
        tap("Continue")
        reach("Collect from a pickup point")
        tap("Collect from a pickup point")
        sees("Choose a pickup point")
    }

    private fun askedAbout(district: String) =
        fake.asked.count { it.startsWith("/delivery/estimate") && "district=$district&" in it }

    private fun neverSays(vararg words: String) {
        for (part in words) assertEquals(part, emptyList<String>(), texts(part))
    }

    @Test
    fun `shows the counters nearby and keeps the others behind a tap`() {
        counter("Lakeside", "Kaski")
        costs { 10_000 }
        counters()
        sees("In Kathmandu")
        sees("New Road counter")
        seesNot("Lakeside counter")
        assertEquals(0, askedAbout("Kaski"))
        reach("Show 1 in other districts")
        tap("Show 1 in other districts")
        sees("In other districts")
        sees("Lakeside counter")
    }

    @Test
    fun `says that there is none nearby`() {
        counters("Lalitpur")
        sees("There is no pickup point in Lalitpur.")
        sees("In other districts")
        sees("New Road counter")
    }

    @Test
    fun `finds one among many by its district, place or name`() {
        for (district in listOf("Kaski", "Morang", "Jhapa", "Parsa", "Banke", "Chitwan")) counter("$district Bazaar", district)
        counters("Lalitpur")
        type("Find a pickup point", "झापा")
        until("only that one is left") { texts("Bazaar counter").size == 1 }
        sees("Jhapa Bazaar counter")
        type("Find a pickup point", "new road 5")
        sees("New Road counter")
        type("Find a pickup point", "Atlantis")
        sees("No pickup point matches this.")
    }

    @Test
    fun `says for each counter what it costs and what it saves`() {
        counter("Lakeside", "Kaski")
        counter("Biratnagar", "Morang")
        costs { mapOf("Kaski" to 15_000L, "Morang" to 25_000L)[it] ?: 10_000 }
        counters()
        sees("Delivery Rs. 50, Rs. 50 less than to the door")
        reach("Show 2 in other districts")
        tap("Show 2 in other districts")
        sees("Delivery Rs. 100, the same as to the door")
        sees("Rs. 150 to Kaski, minus Rs. 50 for collecting")
        sees("Delivery Rs. 200, Rs. 100 more than to the door")
        sees("Rs. 250 to Morang, minus Rs. 50 for collecting")
        assertEquals(1, askedAbout("Kaski"))
    }

    @Test
    fun `promises no saving where delivery is free anyway`() {
        costs { 0 }
        counters()
        sees("Free delivery, the same as to the door")
        neverSays("less")
    }

    @Test
    fun `promises no exact saving while the fee isn't known`() {
        fake.till.feeTo = { 10_000 }
        fake.instead["/delivery/estimate"] = { refusal(500, "internal_error") }
        counters()
        sees("Up to Rs. 50 less delivery per parcel")
        neverSays("than to the door")
        reach("New Road counter")
        tap("New Road counter")
        sees("Delivery Rs. 50, Rs. 50 less than to the door") // from the price of the order itself
    }

    @Test
    fun `leads with the chosen counter and names the recipient apart from it`() {
        counter("Lakeside", "Kaski")
        costs { if (it == "Kaski") 20_000 else 10_000 }
        counters("Lalitpur")
        reach("Lakeside counter")
        tap("Lakeside counter")
        sees("Collect from: Lakeside counter, Kaski")
        neverSays("Delivering to")
        sees("Recipient")
        sees("Nothing is brought to this address.")
        sees("Delivery Rs. 150, Rs. 50 more than to the door")
    }

    @Test
    fun `says beside the button where an order to the door goes`() {
        lastLook()
        sees("Delivering to: Sita Rai, Kathmandu")
    }

    @Test
    fun `counts as nearby what is near the chosen district, not near an address that the app picked`() {
        counter("Lakeside", "Kaski")
        signedIn()
        fake.till.addresses += home("a1", "Asha Rai", default = true)
        shop.prefs.district = "Kaski"
        fake.terms = { district, offer -> DeliveryEstimate(offer, 1, 2, 10_000, codAvailable = district != "Kaski") }
        start("/products/goldstar-032?variant=v-41")
        tap("Collect from a pickup point")
        tap("Continue")
        sees("In Kaski")
        sees("Lakeside counter")
        seesNot("New Road counter")
    }

    @Test
    fun `speaks of the counter all the way`() {
        costs { 10_000 }
        counters()
        reach("New Road counter")
        tap("New Road counter")
        sees("The parcel reaches the counter")
        neverSays("rider", "Rider", "to this address is", "order arrives")
        reach("This is a gift")
        tap("This is a gift")
        sees("With cash on delivery, the recipient pays Rs. 1,640 at the counter.")
        sees("At the counter a 6-digit code is needed.")
        neverSays("rider", "at the door.", "You give")
    }

    @Test
    fun `says who pays for a gift to the door`() {
        lastLook()
        sees("You give the code")
        reach("This is a gift")
        tap("This is a gift")
        sees("The recipient gives the code")
        sees("They pay Rs. 1,690 in cash, then give the code.")
        neverSays("You give", "You pay", "You get")
    }

    @Test
    fun `promises no cash where none is taken`() {
        buyNow()
        typeAddress("Humla")
        tap("Continue")
        sees("Not available in your district")
        reach("This is a gift")
        tap("This is a gift")
        sees("Prices stay off the parcel")
        neverSays("You pay in cash", "recipient pays", "They pay", "in cash,")
        sees("Collect from a pickup point")
    }
}
