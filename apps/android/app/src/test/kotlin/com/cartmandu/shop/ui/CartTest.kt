package com.cartmandu.shop.ui

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isEnabled
import androidx.compose.ui.test.isNotEnabled
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import com.cartmandu.shop.data.ChangeItem
import com.cartmandu.shop.refusal
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

private const val STEPS = 10

class CartTest : ScreenTest() {
    private fun startWithShoes() {
        start("/products/goldstar-032?variant=v-41")
        tap("Add to cart")
        sees("Added to your cart.")
    }

    @Test
    fun `a button that needs a size asks for it and adds nothing`() {
        start("/products/goldstar-032")
        tap("Add to cart")
        tap("Buy now")
        sees("Choose a size first")
        assertFalse(fake.asked.any { it == "/cart/items" })
    }

    @Test
    fun `from the product to the cart and back`() {
        startWithShoes()
        tap("View cart")
        sees("Your cart (1 item)")
        sees("Size: EU 41")
        sees("Rs. 1,690")
        screen.onNodeWithContentDescription("Back").performClick()
        sees("Add to cart")
        screen.onNodeWithContentDescription("Back").performClick()
        sees("Popular right now")
        screen.onNodeWithContentDescription("(1 item)").assertExists("the tab shows how many")
    }

    @Test
    fun `an item opens its product with the name that the row shows`() {
        startWithShoes()
        tap("View cart")
        sees("Your cart (1 item)")
        shop.shelf.changed("/products", said = "", shop.shelf.owner) // as if this phone had never opened it
        val answer = fake.hold("/products/goldstar-032")
        tap("Goldstar 032 Shoes")
        seesNot("Your cart (1 item)")
        sees("Goldstar 032 Shoes")
        screen.onNodeWithText("Add to cart").assertIsNotEnabled()
        answer.countDown()
        sees("Choose a size first")
    }

    @Test
    fun `adding the same again says how many there are`() {
        startWithShoes()
        tap("Add to cart")
        sees("You have 2 of these")
    }

    @Test
    fun `several taps on one more are one change`() {
        startWithShoes()
        tap("View cart")
        repeat(3) { screen.onNodeWithContentDescription("One more").performClick() }
        sees("Rs. 6,460")
        assertEquals(listOf(ChangeItem(quantity = 4)), fake.till.changes)
        screen.onNodeWithContentDescription("Quantity: 4").assertExists()
    }

    @Test
    fun `a tap while the last change is on its way counts too`() {
        startWithShoes()
        tap("View cart")
        fake.till.changeMs = 900
        screen.onNodeWithContentDescription("One more").performClick()
        until("the first change on its way") { fake.till.changes.size == 1 }
        screen.onNodeWithContentDescription("One more").performClick()
        sees("Rs. 4,870")
        assertEquals(listOf(2, 3), fake.till.changes.map { it.quantity })
        until("a total that is right") {
            screen.onAllNodes(hasText("Proceed to checkout") and isEnabled()).fetchSemanticsNodes().isNotEmpty()
        }
    }

    @Test
    fun `a new visitor has an empty cart without asking for it`() {
        start()
        tap("Cart")
        sees("Your cart is empty.")
        assertFalse(fake.asked.any { it == "/cart" })
    }

    @Test
    fun `what was removed comes back with undo, as it was`() {
        startWithShoes()
        fake.till.items = fake.till.items.map { it.copy(quantity = 2, selected = false) }
        tap("View cart")
        sees("Tick at least one item")
        tap("Remove")
        sees("Your cart is empty.")
        tap("Undo")
        sees("Size: EU 41")
        val line = fake.till.items.single()
        assertEquals(2 to false, line.quantity to line.selected)
    }

    @Test
    fun `without a ticked item there is no checkout`() {
        startWithShoes()
        tap("View cart")
        screen.onNodeWithText("Proceed to checkout").assertIsEnabled()
        screen.onNodeWithContentDescription("Include Goldstar 032 Shoes in checkout").performClick()
        sees("Tick at least one item")
        screen.onNodeWithText("Proceed to checkout").assertIsNotEnabled()
    }

    @Test
    fun `an item can wait and come back`() {
        startWithShoes()
        tap("View cart")
        tap("Save for later")
        sees("Saved for later (1)")
        tap("Move to cart")
        sees("Your cart (1 item)")
        seesNot("Saved for later (1)")
    }

    @Test
    fun `says why something could not be added`() {
        fake.instead["/cart/items"] = { refusal(409, "insufficient_stock") }
        start("/products/goldstar-032?variant=v-41")
        tap("Add to cart")
        sees("Not enough stock for that quantity.")
    }

    @Test
    fun `an empty cart leads on`() {
        start()
        tap("Cart")
        sees("Your cart is empty.")
        sees("Khukuri")
        tap("Browse products")
        sees("Goldstar 032 Shoes")
        assertTrue(fake.till.changes.isEmpty())
    }

    /** A finger on the line, that goes [far] of the way to the left. */
    private fun swipeLine(far: Float) {
        val y = screen.onNodeWithText("Size: EU 41").fetchSemanticsNode().boundsInRoot.center.y
        screen.onRoot().performTouchInput {
            down(Offset(width * 0.9f, y))
            repeat(STEPS) { moveBy(Offset(-width * far / STEPS, 0f), delayMillis = 40) }
            advanceEventTime(200) // it rests, so this is no flick
            up()
        }
    }

    @Test
    fun `a line can be swiped away, and comes back with undo`() {
        startWithShoes()
        tap("View cart")
        sees("Size: EU 41")
        swipeLine(0.7f)
        sees("Your cart is empty.")
        assertTrue(fake.till.items.isEmpty())
        tap("Undo")
        sees("Size: EU 41")
        assertEquals(1, fake.till.items.size)
    }

    @Test
    fun `a short swipe takes nothing away`() {
        startWithShoes()
        tap("View cart")
        sees("Size: EU 41")
        swipeLine(0.2f)
        later(400)
        sees("Size: EU 41")
        assertEquals(1, fake.till.items.size)
    }

    @Test
    fun `a swiped line comes back when the shop could not remove it`() {
        startWithShoes()
        tap("View cart")
        sees("Size: EU 41")
        val before = screen.onNodeWithText("Size: EU 41").fetchSemanticsNode().boundsInRoot
        fake.instead["/cart/items"] = { refusal(500, "internal") }
        swipeLine(0.7f)
        sees("Something went wrong")
        until("the line in its place") { screen.onNodeWithText("Size: EU 41").fetchSemanticsNode().boundsInRoot.left == before.left }
        assertEquals(1, fake.till.items.size)
    }

    @Test
    fun `a message does not lie on the checkout button`() {
        startWithShoes()
        screen.onNodeWithContentDescription("Back").performClick()
        tap("Cart")
        sees("Proceed to checkout")
        later(400)
        val message = screen.onNodeWithText("Added to your cart.").fetchSemanticsNode().boundsInRoot
        val button = screen.onNodeWithText("Proceed to checkout").fetchSemanticsNode().boundsInRoot
        assertTrue("$message above $button", message.bottom <= button.top)
    }

    @Test
    fun `one more is felt lightly`() {
        startWithShoes()
        tap("View cart")
        sees("Size: EU 41")
        touch.felt.clear()
        screen.onNodeWithContentDescription("One more").performClick()
        assertEquals(listOf(HapticFeedbackType.SegmentTick), touch.felt)
    }

    @Test
    fun `without internet the number stays as it is`() {
        startWithShoes()
        tap("View cart")
        sees("Size: EU 41")
        screen.onNodeWithContentDescription("One more").assertIsEnabled()
        val greyButton = hasContentDescription("One more") and isNotEnabled()
        cutOffUntil("\"One more\" is off") { screen.onAllNodes(greyButton).fetchSemanticsNodes().isNotEmpty() }
        swipeLine(0.7f)
        later(400)
        sees("Size: EU 41")
        assertEquals(1, fake.till.items.size)
    }
}
