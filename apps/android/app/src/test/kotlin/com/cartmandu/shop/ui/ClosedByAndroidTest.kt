package com.cartmandu.shop.ui

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isSelectable
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import com.cartmandu.shop.data.Recommendation
import com.cartmandu.shop.data.Recommendations
import com.cartmandu.shop.json
import com.cartmandu.shop.order
import com.cartmandu.shop.question
import com.cartmandu.shop.rules.OrderStatus
import mockwebserver3.MockResponse
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

private const val FAR = "Thing 33"
private const val SHOES = "Goldstar 032 Shoes"
private const val SEARCH_ORDERS = "Order number, seller or product"

/** Android closes an app in the background when it needs the memory. The buyer comes back to it, and
 *  must not notice: every page is where they left it, with what they had chosen and typed. */
class ClosedByAndroidTest : ScreenTest() {
    /** Four pages of products, in a shop that can't answer all of them at once. */
    private fun longShelf() {
        fake.shelf = List(40) { fake.summary("thing-$it", "Thing $it", "चिज $it", 100_000L + it) }
        fake.pageSize = 10
    }

    private fun shows(text: String) {
        sees(text)
        screen.onNodeWithText(text, substring = true).assertIsDisplayed()
    }

    private fun lists() = fake.asked.filter { it.startsWith("/products?") }

    @Test
    fun `a long list is at the same product, with its filters and its order`() {
        longShelf()
        start("/products")
        tap("Newest")
        tap("Biggest discount")
        tap("Filters")
        tap("20% or more")
        tap("Show results")
        sees("Filters (1)")
        scrollTo(FAR)
        fake.asked.clear()
        closedByAndroid()
        shows(FAR)
        sees("Filters (1)")
        sees("Biggest discount")
        assertTrue("${lists()}", lists().isNotEmpty() && lists().all { "min_discount=20" in it && "sort=discount" in it })
    }

    @Test
    fun `it is there at once, and then as it is now`() {
        longShelf()
        start("/products")
        scrollTo(FAR)
        // One whole row more, so that the pairs below it stay together.
        fake.shelf = listOf(fake.khukuri, fake.shoes) + fake.shelf.map { it.copy(nameEn = "New ${it.nameEn}") }
        fake.asked.clear()
        val wake = fake.sleep()
        closedByAndroid()
        shows(FAR)
        wake.countDown()
        shows("New $FAR")
        assertEquals("the start of the list", 1, lists().count { "cursor" !in it })
        scrollTo("Khukuri")
    }

    @Test
    fun `when the shop fails half way the old list stays`() {
        longShelf()
        start("/products")
        scrollTo(FAR)
        val wake = fake.sleep()
        closedByAndroid()
        shows(FAR)
        val answers = ArrayDeque(listOf(fake.page(0)))
        fake.instead["/products"] = { answers.removeFirstOrNull() ?: MockResponse(code = 503) }
        wake.countDown()
        until("the second page") { lists().any { "cursor=10" in it } }
        later(300)
        shows(FAR)
    }

    @Test
    fun `whoever moves on before the list is there stays where they are`() {
        longShelf()
        val ideas = List(8) { Recommendation(fake.summary("idea-$it", "Idea $it", "विचार $it", 100_000), "popular") }
        fake.instead["/recommendations"] = { json(Recommendations(ideas)) }
        start()
        scrollTo(FAR)
        shop.shelf.belongsTo("somebody else") // so the phone has nothing to show at once
        val answer = fake.hold("/products")
        closedByAndroid()
        scrollTo("Idea 7")
        answer.countDown()
        until("all pages") { lists().any { "cursor=30" in it } }
        later(300)
        seesNot(FAR)
        sees("Idea 7")
    }

    @Test
    fun `home is where it was`() {
        longShelf()
        start()
        scrollTo(FAR)
        fake.sleep()
        closedByAndroid()
        shows(FAR)
    }

    @Test
    fun `a product is where it was, with the size that was chosen`() {
        repeat(3) { fake.questions.all += question("q-$it", "Is number $it good?") }
        start("/products/goldstar-032")
        tap("42")
        scrollTo("Is number 1 good?")
        fake.sleep()
        closedByAndroid()
        shows("Is number 1 good?")
        scrollTo("Choose a size".takeIf { texts(it).isNotEmpty() } ?: "42")
        screen.onNode(isSelectable() and hasText("42")).assertIsSelected()
    }

    @Test
    fun `back from a product the list behind it is where it was`() {
        longShelf()
        fake.shelf += fake.shoes
        start("/products")
        scrollTo(SHOES)
        tap(SHOES)
        sees("Add to cart")
        closedByAndroid()
        sees("Add to cart")
        screen.onNodeWithContentDescription("Back").performClick()
        seesNot("Add to cart")
        shows(SHOES)
    }

    @Test
    fun `orders are where they were, with what was searched for`() {
        repeat(20) { fake.till.placed.all += order("${101 + it}", OrderStatus.DELIVERED) }
        signedIn()
        start("/orders")
        type(SEARCH_ORDERS, "CM-00")
        until("the search") { fake.asked.any { it.startsWith("/orders?") && "q=CM-00" in it } }
        scrollTo("CM-00115-1")
        fake.sleep()
        closedByAndroid()
        shows("CM-00115-1")
        scrollTo("CM-00101-1")
        scrollTo(SEARCH_ORDERS)
        screen.onNode(hasSetTextAction() and hasText("CM-00")).assertExists()
    }
}
