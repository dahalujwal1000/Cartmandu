package com.cartmandu.shop.ui

import com.cartmandu.shop.rules.Language
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** A district has its Nepali name on Nepali pages. What the shop is asked for stays the same. */
class DistrictNamesTest : ScreenTest() {
    @Test
    fun `a Nepali reader finds, chooses and reads a district in Nepali`() {
        shop.prefs.language = Language.NE
        start("/products/goldstar-032?variant=v-41")
        tap("जिल्ला छान्नुहोस्")
        type("जिल्ला खोज्नुहोस्", "ललितपूर")
        sees("Lalitpur")
        assertEquals(emptyList<String>(), texts("काठमाडौं"))
        tap("ललितपुर")
        sees("ललितपुर")
        assertEquals("Lalitpur", shop.prefs.district)
        until("the shop is asked with the name it knows") { fake.asked.any { "district=Lalitpur" in it } }
        assertEquals("no English name is left on the page", emptyList<String>(), texts("Lalitpur"))
    }

    @Test
    fun `another language keeps the district and what delivery there is like`() {
        shop.prefs.district = "Kathmandu"
        start("/products/goldstar-032?variant=v-41")
        sees("Kathmandu")
        val before = fake.asked.count { "estimate" in it }
        screen.runOnIdle { shop.prefs.language = Language.NE }
        sees("काठमाडौं")
        assertEquals("Kathmandu", shop.prefs.district)
        assertEquals("nothing to ask again", before, fake.asked.count { "estimate" in it })
    }

    @Test
    fun `in English the list names both, and Nepali letters find it too`() {
        start("/products/goldstar-032?variant=v-41")
        tap("Choose district")
        type("Find a district", "काठमाडौं")
        until("only that one, with both names") { texts("Kathmandu").any { "काठमाडौं" in it } }
        assertTrue(texts("Humla").isEmpty())
    }
}
