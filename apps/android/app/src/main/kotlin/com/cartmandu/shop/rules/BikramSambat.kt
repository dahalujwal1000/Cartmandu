package com.cartmandu.shop.rules

import java.time.LocalDate
import java.time.temporal.ChronoUnit

/**
 * Days in each month (Baisakh to Chaitra), one row per year from [FIRST_YEAR]. The calendar
 * committee sets them each year, so they can't be computed. The same table as the website's
 * (apps/web/src/lib/bikramSambat.ts), which says where it comes from.
 */
private val MONTH_DAYS = arrayOf(
    intArrayOf(31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 30, 30), // 2070
    intArrayOf(31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30), // 2071
    intArrayOf(31, 32, 31, 32, 31, 30, 30, 29, 30, 29, 30, 30), // 2072
    intArrayOf(31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31), // 2073
    intArrayOf(31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30), // 2074
    intArrayOf(31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30), // 2075
    intArrayOf(31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30), // 2076
    intArrayOf(31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31), // 2077
    intArrayOf(31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30), // 2078
    intArrayOf(31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30), // 2079
    intArrayOf(31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30), // 2080
    intArrayOf(31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31), // 2081
    intArrayOf(31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30), // 2082
    intArrayOf(31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30), // 2083
    intArrayOf(31, 31, 32, 31, 31, 30, 30, 30, 29, 30, 30, 30), // 2084
    intArrayOf(31, 32, 31, 32, 30, 31, 30, 30, 29, 30, 30, 30), // 2085
    intArrayOf(30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30), // 2086
    intArrayOf(31, 31, 32, 31, 31, 31, 30, 30, 29, 30, 30, 30), // 2087
    intArrayOf(30, 31, 32, 32, 30, 31, 30, 30, 29, 30, 30, 30), // 2088
    intArrayOf(30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30), // 2089
    intArrayOf(30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30), // 2090
)
private const val FIRST_YEAR = 2070

/** 1 Baisakh 2070 BS. */
private val ANCHOR = LocalDate.of(2013, 4, 14)

private val MONTHS_EN = listOf(
    "Baisakh", "Jestha", "Asar", "Shrawan", "Bhadra", "Ashwin",
    "Kartik", "Mangsir", "Poush", "Magh", "Falgun", "Chaitra",
)
private val MONTHS_NE = listOf(
    "बैशाख", "जेठ", "असार", "साउन", "भदौ", "असोज",
    "कात्तिक", "मंसिर", "पुस", "माघ", "फागुन", "चैत",
)

/** "1 Baisakh 2083 BS" in English, "१ बैशाख २०८३" in Nepali; null outside the table. */
fun formatBs(date: LocalDate, language: Language): String? {
    var days = ChronoUnit.DAYS.between(ANCHOR, date)
    if (days < 0) return null
    MONTH_DAYS.forEachIndexed { year, months ->
        months.forEachIndexed { month, length ->
            if (days < length) return write(days.toInt() + 1, month, FIRST_YEAR + year, language)
            days -= length
        }
    }
    return null
}

private fun write(day: Int, month: Int, year: Int, language: Language) = when (language) {
    Language.EN -> "$day ${MONTHS_EN[month]} $year BS"
    Language.NE -> digits("$day ${MONTHS_NE[month]} $year", language)
}
