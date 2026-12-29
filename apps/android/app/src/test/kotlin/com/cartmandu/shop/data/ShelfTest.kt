package com.cartmandu.shop.data

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import com.cartmandu.shop.testKey
import java.io.File
import java.util.concurrent.TimeUnit
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

private const val ORDERS = "/orders?active_first=true"

@RunWith(RobolectricTestRunner::class)
class ShelfTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val folder = File(context.cacheDir, "shelf-test")
    private var now = System.currentTimeMillis()
    private val shelf = shelf()

    private fun shelf(most: Long = 1_000_000) = Shelf(folder, Vault(context, ::testKey), most) { now }

    private fun files() = folder.listFiles().orEmpty().toList()

    @Test
    fun `keeps a page, also for the next start of the app`() {
        shelf.put(ORDERS, """{"items": []}""", shelf.owner)

        assertEquals("""{"items": []}""", shelf.find(ORDERS))
        assertEquals("""{"items": []}""", shelf().find(ORDERS))
        assertNull(shelf.find("/orders"))
    }

    @Test
    fun `nobody who copies the files can read them`() {
        shelf.put(ORDERS, "Asha Rai, Kathmandu", shelf.owner)

        assertFalse("Asha" in files().single().readText())
        assertFalse("active_first" in files().single().name)
        files().single().writeText("something else")
        assertNull(shelf.find(ORDERS))
    }

    @Test
    fun `after seven days it is too old`() {
        shelf.put(ORDERS, "{}", shelf.owner)
        now += TimeUnit.DAYS.toMillis(7) - 60_000
        assertEquals("{}", shelf.find(ORDERS))

        now += 120_000

        assertNull(shelf.find(ORDERS))
        assertTrue(files().isEmpty())
    }

    @Test
    fun `a change makes the pages about it wrong, and no others`() {
        for (page in listOf("/orders", "/orders/o1", "/cart", "/products/topi")) shelf.put(page, "{}", shelf.owner)

        shelf.changed("/orders/o1/cancel", "{}", shelf.owner)
        assertNull(shelf.find("/orders"))
        assertNull(shelf.find("/orders/o1"))
        assertEquals("{}", shelf.find("/cart"))

        // An order takes things out of the cart.
        shelf.changed("/checkout", "{}", shelf.owner)
        assertNull(shelf.find("/cart"))
        assertEquals("{}", shelf.find("/products/topi"))
    }

    @Test
    fun `after a change the cart and the wishlist are there as they are now`() {
        shelf.put("/cart", "one thing", shelf.owner)

        shelf.changed("/cart/items", "two things", shelf.owner)
        shelf.changed("/wishlist/topi", "a topi", shelf.owner)

        assertEquals("two things", shelf.find("/cart"))
        assertEquals("a topi", shelf.find("/wishlist"))
    }

    @Test
    fun `is empty for the next person, also when an answer comes late`() {
        shelf.belongsTo("asha")
        val before = shelf.owner
        shelf.put(ORDERS, "{}", before)
        shelf().belongsTo("asha")
        assertEquals("{}", shelf.find(ORDERS))

        shelf.belongsTo(null)
        shelf.put("/addresses", "[]", before)
        shelf.changed("/cart/items", "{}", before)

        assertTrue(files().isEmpty())
        assertNull(shelf.find("/addresses"))
    }

    @Test
    fun `the oldest pages make room for new ones`() {
        val small = shelf(most = 3_000)
        for (i in 1..5) {
            now += 1_000
            small.put("/products/$i", "x".repeat(900), small.owner)
        }

        assertNull(small.find("/products/1"))
        assertEquals(900, small.find("/products/5")?.length)
        assertTrue(files().sumOf(File::length) <= 3_000)
    }
}
