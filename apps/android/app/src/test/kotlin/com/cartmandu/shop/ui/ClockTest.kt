package com.cartmandu.shop.ui

import com.cartmandu.shop.rules.Language
import com.cartmandu.shop.texts.testTexts
import com.cartmandu.shop.ui.parts.timeLeft
import org.junit.Assert.assertEquals
import org.junit.Test

private const val SECOND = 1_000L
private const val HOUR = 3_600 * SECOND

class ClockTest {
    private val en = testTexts(Language.EN)
    private val ne = testTexts(Language.NE)

    @Test
    fun `days are named only while there are some`() {
        assertEquals("2d 01h 00m 05s", timeLeft(49 * HOUR + 5 * SECOND, true, en))
        assertEquals("1d 00h 00m 00s", timeLeft(24 * HOUR, true, en))
        assertEquals("23h 59m 59s", timeLeft(24 * HOUR - 1, true, en))
        assertEquals("23h 59m", timeLeft(24 * HOUR - 1, false, en))
    }

    @Test
    fun `Nepali readers see their own digits`() {
        assertEquals(ne("sale.short", "h" to "०३", "m" to "००", "s" to "०९"), timeLeft(3 * HOUR + 9 * SECOND, true, ne))
    }

    @Test
    fun `it never counts below nothing`() {
        assertEquals("Updating…", timeLeft(0, true, en))
        assertEquals("Updating…", timeLeft(-HOUR, true, en))
    }
}
