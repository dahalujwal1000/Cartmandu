package com.cartmandu.shop.ui

import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isSelectable
import org.junit.Test

/** From a measure to a size. */
class SizeGuideTest : ScreenTest() {
    private val foot = "Your foot length, in cm or inches"

    private fun openGuide() {
        start("/products/goldstar-032")
        scrollTo("Size guide")
        tap("Size guide")
        sees("Stand on a sheet of paper")
    }

    @Test
    fun `it finds the size, and one tap chooses it`() {
        openGuide()
        type(foot, "26")
        sees("Take EU 41.")
        tap("Choose EU 41")
        seesNot("Stand on a sheet of paper")
        screen.onNode(isSelectable() and hasText("41")).assertIsSelected()
        seesNot("Choose a size first")
    }

    @Test
    fun `it says when that size is sold out, or when none fits`() {
        openGuide()
        type(foot, "27")
        sees("EU 43 would fit, but it is sold out.")
        type(foot, "31")
        sees("Even the largest size here would be too small.")
        type(foot, "10")
        sees("10 inches are 25.4 cm.")
        sees("Take EU 41.")
        type(foot, "")
        seesNot("Take EU")
    }

    @Test
    fun `it shows all sizes with what they fit`() {
        openGuide()
        sees("Foot up to (cm)")
        sees("26.7") // EU 42
        sees("8") // the same in UK sizes
    }

    @Test
    fun `without sizes of a known measure there is no guide`() {
        fake.detail = fake.detail.copy(variants = fake.detail.variants.take(1).map { it.copy(attributes = emptyMap()) })
        start("/products/goldstar-032")
        scrollTo("Best offer from")
        seesNot("Size guide")
    }
}
