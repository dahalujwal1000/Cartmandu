package com.cartmandu.shop.rules

import kotlin.math.floor

/** The axis spans at least this share of the price, so a 1% change never looks like a crash. */
private const val MIN_SPAN = 0.3
private const val STEPS = 5
private const val PAISA_PER_RUPEE = 100L

/** Round amounts in rising order, in paisa: Rs. 1, 2, 3, 4, 5, 10, 20, 30, 40, 50, 100, … */
private fun roundStep(n: Int): Long {
    var step = (n % STEPS + 1) * PAISA_PER_RUPEE
    repeat(n / STEPS) { step *= 10 }
    return step
}

/** Bottom, middle and top of the price axis: round rupee amounts (in paisa) around the prices. */
fun priceTicks(prices: List<Long>): List<Long> {
    val low = prices.min()
    val high = prices.max()
    val margin = maxOf(0.0, high * MIN_SPAN - (high - low)) / 2
    return generateSequence(0) { it + 1 }.map(::roundStep).map { step ->
        val bottom = Math.floorDiv(floor(low - margin).toLong(), step) * step
        listOf(bottom, bottom + step, bottom + 2 * step)
    }.first { it.last() >= high + margin }
}
