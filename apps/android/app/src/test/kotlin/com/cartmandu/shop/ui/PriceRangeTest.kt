package com.cartmandu.shop.ui

import com.cartmandu.shop.rules.priceRangeProblem
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class PriceRangeTest : ScreenTest() {
    private fun filter(min: String, max: String) {
        start("/products")
        tap("Filters")
        type("Min price (Rs.)", min)
        type("Max price (Rs.)", max)
        tap("Show results")
    }

    @Test
    fun `a lowest price above the highest is not asked for, and says why`() {
        filter("2000", "1000")
        sees("The lowest price is above the highest.")
        assertTrue(fake.asked.none { "min_price" in it })
        type("Max price (Rs.)", "3000")
        seesNot("The lowest price is above the highest.")
        tap("Show results")
        until("both asked for") { fake.asked.any { "min_price=200000" in it && "max_price=300000" in it } }
    }

    @Test
    fun `a price that is no number is not left out in silence`() {
        filter("cheap", "")
        sees("Write each price in numbers")
        assertTrue(fake.asked.none { "min_price" in it })
    }

    @Test
    fun `Nepali digits are numbers too`() {
        filter("१०००", "२०००")
        until("both asked for") { fake.asked.any { "min_price=100000" in it && "max_price=200000" in it } }
    }

    @Test
    fun `either end may be empty, and both may be the same`() {
        for ((min, max) in listOf("" to "", "500" to "", "" to "500", "500" to "500")) {
            assertEquals("$min-$max", null, priceRangeProblem(min, max))
        }
        assertEquals("catalog.priceOrder", priceRangeProblem("500.50", "500"))
    }
}
