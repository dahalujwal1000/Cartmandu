package com.cartmandu.shop.rules

import com.cartmandu.shop.Project
import com.cartmandu.shop.text
import org.junit.Assert.assertEquals
import org.junit.Test

class DistrictsTest {
    /** Each of the 77 with its Nepali name. */
    private val names = Project.json("apps/web/src/i18n/districtNames.ne.json").let { all -> all.keys.associateWith(all::text) }

    private fun found(part: String) = names.filter { (name, nepali) -> isMeant(part, name, nepali) }.keys

    @Test
    fun `finds each district by its English and its Nepali name`() {
        assertEquals(77, names.size)
        for ((name, nepali) in names) {
            assertEquals(name, name, found(name).minByOrNull { it.length })
            assertEquals(nepali, true, name in found(nepali))
        }
    }

    @Test
    fun `finds a district however people write it with English letters`() {
        val written = mapOf(
            "chitawan" to "Chitwan", "Kabhre" to "Kavrepalanchok", "kavre" to "Kavrepalanchok", "Makawanpur" to "Makwanpur",
            "Sindhupalchowk" to "Sindhupalchok", "tehrathum" to "Terhathum", "Kapilbastu" to "Kapilvastu", "udaypur" to "Udayapur",
            "dhanusa" to "Dhanusha", "Dandeldhura" to "Dadeldhura", "bardia" to "Bardiya", "ktm" to "Kathmandu", "Tanahu" to "Tanahun",
            "east rukum" to "Rukum East", "Rukum-West" to "Rukum West", "sankhuwa sabha" to "Sankhuwasabha",
        )
        for ((typed, district) in written) assertEquals(typed, setOf(district), found(typed))
        assertEquals("the old Nawalparasi is two districts now", setOf("Nawalpur", "Parasi"), found("Nawalparasi"))
    }

    @Test
    fun `finds a district without the right long vowel or nasal sign in Nepali`() {
        val written = mapOf(
            "काठमाडौँ" to "Kathmandu", "काठमाण्डौ" to "Kathmandu", "पांचथर" to "Panchthar", "रुपन्देही" to "Rupandehi",
            "मोरंग" to "Morang", "कंचनपुर" to "Kanchanpur", "सुर्खेत " to "Surkhet", "ओखलढुंगा" to "Okhaldhunga",
            "काभ्रे" to "Kavrepalanchok",
        )
        for ((typed, district) in written) assertEquals(typed, setOf(district), found(typed))
    }

    @Test
    fun `doesn't lose a district on the way to its whole name`() {
        for ((name, nepali) in names) {
            for (word in listOf(name, nepali)) for (n in 1..word.length) assertEquals(word.take(n), true, name in found(word.take(n)))
        }
        for (n in 1.."रुपन्देही".length) assertEquals(true, "Rupandehi" in found("रुपन्देही".take(n)))
    }

    @Test
    fun `finds nothing for a place that is no district, and everything before anything is typed`() {
        assertEquals(emptySet<String>(), found("London"))
        assertEquals(names.keys, found("  "))
    }
}
