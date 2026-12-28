package com.cartmandu.shop.ui

import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.performSemanticsAction
import com.cartmandu.shop.order
import com.cartmandu.shop.refusal
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** The page of a seller, and the ways to it. */
class SellerTest : ScreenTest() {
    private val listed get() = fake.asked.filter { it.startsWith("/products?") }

    private fun openSeller() {
        start("/shops/asha-store")
        sees("Asha Store")
    }

    @Test
    fun `says who the seller is and how they have done, and shows what they sell`() {
        openSeller()
        sees("Verified")
        sees("Ships from Lalitpur")
        sees("On Cartmandu since 2 Mar 2026")
        sees("4.5 out of 5 (12 reviews)")
        sees("48")
        sees("92% of 40 orders went well")
        scrollTo("Products from this shop")
        scrollTo("Khukuri")
        assertTrue("$listed", "/products?sort=newest&seller=asha-store&limit=24" in listed)
    }

    @Test
    fun `how the orders are counted, and who is behind the shop`() {
        openSeller()
        tap("92% of 40 orders went well")
        sees("2 came late")
        sees("1 was cancelled by the shop or not sent in time")
        sees("These are the orders of the last 90 days that have ended.")
        screen.onNode(SemanticsMatcher.keyIsDefined(SemanticsActions.Dismiss)).performSemanticsAction(SemanticsActions.Dismiss)
        tap("Who is behind this shop")
        sees("301234567 (sample)")
        sees("Registered, 13% is included in the prices")
    }

    @Test
    fun `a new shop has no record, no reviews and nothing that isn't known`() {
        fake.seller = fake.seller.copy(
            verified = false, record = null, ratingAverage = null, ratingCount = 0, ordersCompleted = 0,
            panVatNumber = null, vatRegistered = false,
        )
        openSeller()
        sees("No reviews yet")
        sees("Too few orders to tell yet.")
        seesNot("Verified")
        tap("Who is behind this shop")
        sees("Cartmandu has not checked this business yet.")
        sees("Send the shop a message here. If it does not help:")
        sees("Complain to Cartmandu")
        seesNot("PAN/VAT number")
    }

    @Test
    fun `another order of the products stays in the shop`() {
        openSeller()
        scrollTo("Newest")
        tap("Newest")
        tap("Price: low to high")
        until("the new order") { "sort=price_asc" in listed.last() }
        assertTrue(listed.last(), "seller=asha-store" in listed.last())
        sees("Asha Store")
    }

    @Test
    fun `a shop that is closed says so`() {
        fake.instead["/shops/"] = { refusal(404, "shop_not_found") }
        start("/shops/gone")
        sees("This shop does not exist or is closed.")
    }

    @Test
    fun `a shop with nothing on sale says so`() {
        fake.shelf = emptyList()
        openSeller()
        scrollTo("This shop has nothing on sale right now.")
    }

    @Test
    fun `the product page leads to the shop that sells it`() {
        start("/products/goldstar-032")
        reach("Asha Store")
        tap("Asha Store")
        sees("Ships from Lalitpur")
    }

    @Test
    fun `the cart leads to the shop`() {
        start("/products/goldstar-032?variant=v-41")
        tap("Add to cart")
        tap("View cart")
        sees("Asha")
        tap("Asha")
        sees("Ships from Lalitpur")
        sees("4.5 out of 5 (12 reviews)")
        assertEquals(listOf("/shops/asha-store"), fake.asked.filter { it.startsWith("/shops/") })
    }

    @Test
    fun `an order leads to the shop, also when the product has another seller by now`() {
        fake.till.placed.all += order("1001", "PLACED")
        signedIn()
        start("/orders/1001")
        reach("Asha Store")
        tap("Asha Store")
        sees("4.5 out of 5 (12 reviews)")
    }

    @Test
    fun `without an offer of the shop its page can't be found, and the app says why`() {
        fake.detail = fake.detail.copy(variants = emptyList())
        fake.till.placed.all += order("1001", "PLACED")
        signedIn()
        start("/orders/1001")
        reach("Asha Store")
        tap("Asha Store")
        sees("This shop doesn't sell these products any more")
    }
}
