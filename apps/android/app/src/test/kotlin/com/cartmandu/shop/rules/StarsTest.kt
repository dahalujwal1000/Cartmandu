package com.cartmandu.shop.rules

import org.junit.Assert.assertEquals
import org.junit.Test

class StarsTest {
    @Test
    fun `stars are drawn to the nearest half, like on the website`() {
        assertEquals(listOf(1f, 1f, 1f, 0.5f, 0f), starFills(3.7))
        assertEquals(listOf(1f, 1f, 1f, 1f, 1f), starFills(4.8))
        assertEquals(listOf(1f, 1f, 1f, 1f, 0f), starFills(4.2))
        assertEquals(listOf(1f, 0f, 0f, 0f, 0f), starFills(1.0))
    }
}
