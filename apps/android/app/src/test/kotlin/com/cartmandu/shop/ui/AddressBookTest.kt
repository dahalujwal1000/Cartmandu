package com.cartmandu.shop.ui

import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isEnabled
import com.cartmandu.shop.data.Address
import com.cartmandu.shop.refusal
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class AddressBookTest : ScreenTest() {
    private val saved get() = fake.till.addresses

    private fun address(id: String, name: String, default: Boolean = false) = Address(
        id, name, "9812345678", "Bagmati", "Kathmandu", "Kathmandu Metropolitan City", 5, "Lazimpat",
        landmark = null, isDefault = default, qualityFlags = listOf("missing_landmark"),
    )

    private fun openBook() {
        signedIn()
        start()
        tap("Account")
        tap("Saved addresses")
    }

    @Test
    fun `the first address can be added`() {
        openBook()
        sees("No saved addresses yet.")
        tap("Add address")
        tap("Save address")
        sees("Choose a district")
        assertEquals(0, saved.size)
        type("Recipient's name", "Asha Rai")
        type("Mobile number", "9812345678")
        tap("Choose district")
        tap("Lalitpur")
        type("Municipality / Rural municipality", "Lalitpur Metropolitan City")
        tap("Save address")
        sees("Lalitpur Metropolitan City, Lalitpur")
        assertEquals("Bagmati", saved.single().province)
    }

    @Test
    fun `one can be changed and made the default`() {
        saved += address("a1", "Asha Rai", default = true)
        saved += address("a2", "Bina Rai")
        openBook()
        sees("Default address")
        sees("Add a nearby landmark.")
        assertEquals("only the other one can become it", 1, texts("Make default").size)
        tap("Make default")
        until("the other one") { saved.first { it.id == "a2" }.isDefault && !saved.first { it.id == "a1" }.isDefault }
        until("the buttons again") { screen.onAllNodes(hasText("Edit") and isEnabled()).fetchSemanticsNodes().size == 2 }
        tap("Edit")
        type("Nearest landmark (optional)", "Opposite Bhatbhateni, blue gate")
        tap("Save address")
        sees("Landmark: Opposite Bhatbhateni, blue gate")
        val changed = saved.first { it.id == "a1" }
        assertEquals("Asha Rai", changed.recipientName)
        assertEquals(5, changed.ward)
        assertTrue("the default stays with the other", saved.first { it.id == "a2" }.isDefault)
    }

    @Test
    fun `one is removed only after a second yes`() {
        saved += address("a1", "Asha Rai", default = true)
        openBook()
        tap("Remove")
        sees("Delete this address for Asha Rai?")
        tap("Cancel")
        assertEquals(1, saved.size)
        tap("Remove")
        tap("Delete address")
        sees("No saved addresses yet.")
        assertEquals(0, saved.size)
    }

    @Test
    fun `a full book says so, and offers no more`() {
        repeat(10) { saved += address("a$it", "Person $it") }
        openBook()
        sees("Person 0")
        seesNot("Add address")
    }

    @Test
    fun `what the shop refuses is not lost`() {
        openBook()
        tap("Add address")
        fake.instead["/addresses"] = { refusal(409, "address_limit") }
        type("Recipient's name", "Asha Rai")
        type("Mobile number", "9812345678")
        tap("Choose district")
        tap("Lalitpur")
        type("Municipality / Rural municipality", "Lalitpur Metropolitan City")
        tap("Save address")
        until("why") { texts("10").isNotEmpty() }
        sees("Lalitpur Metropolitan City")
    }
}
