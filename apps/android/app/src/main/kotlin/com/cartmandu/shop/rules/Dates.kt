package com.cartmandu.shop.rules

import java.time.LocalDate
import java.time.LocalDateTime
import java.time.OffsetDateTime
import java.time.ZoneOffset

/** Nepal is 5:45 ahead all year. The app's times are the shop's, wherever the phone is. */
private val KATHMANDU = ZoneOffset.ofHoursMinutes(5, 45)

/** Written out, because Android versions differ in how they shorten names ("Sep" or "Sept"), and
 *  the website must show the same. */
private val MONTHS_EN =
    listOf("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sept", "Oct", "Nov", "Dec")
private val DAYS_EN = listOf("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")
private val MONTHS_NE = listOf(
    "जनवरी", "फेब्रुअरी", "मार्च", "अप्रिल", "मे", "जुन",
    "जुलाई", "अगस्ट", "सेप्टेम्बर", "अक्टोबर", "नोभेम्बर", "डिसेम्बर",
)
private val DAYS_NE = listOf("सोम", "मङ्गल", "बुध", "बिहि", "शुक्र", "शनि", "आइत")

private fun kathmandu(timestamp: String): LocalDateTime =
    OffsetDateTime.parse(timestamp).withOffsetSameInstant(KATHMANDU).toLocalDateTime()

/** The day in Nepal at this moment. */
fun kathmanduDay(timestamp: String): LocalDate = kathmandu(timestamp).toLocalDate()

/** Today in Nepal, which can be another day than on the phone. */
fun kathmanduToday(): LocalDate = LocalDate.now(KATHMANDU)

private fun dayAndMonth(date: LocalDate, language: Language) = when (language) {
    Language.EN -> "${date.dayOfMonth} ${MONTHS_EN[date.monthValue - 1]}"
    Language.NE -> digits("${MONTHS_NE[date.monthValue - 1]} ${date.dayOfMonth}", language)
}

/** A calendar day from the server ("2026-12-27") as "Sun 27 Dec". [bs]: with the Nepali date, which
 *  comes first in Nepali. */
fun formatDay(isoDay: String, language: Language, bs: Boolean = false): String {
    val date = LocalDate.parse(isoDay)
    val weekday = date.dayOfWeek.value - 1
    val ad = when (language) {
        Language.EN -> "${DAYS_EN[weekday]} ${dayAndMonth(date, language)}"
        Language.NE -> "${dayAndMonth(date, language)}, ${DAYS_NE[weekday]}"
    }
    val nepali = (if (bs) formatBs(date, language) else null) ?: return ad
    return if (language == Language.NE) "$nepali ($ad)" else "$ad ($nepali)"
}

/** The time of day in Nepal, "8:05" or "20:15". */
fun formatTime(timestamp: String, language: Language): String =
    writeTime(kathmandu(timestamp), language)

private fun writeTime(at: LocalDateTime, language: Language) =
    digits("${at.hour}:${at.minute.toString().padStart(2, '0')}", language)

/** Day and time in Nepal, "27 Dec, 20:15". */
fun formatDateTime(timestamp: String, language: Language, bs: Boolean = false): String {
    val at = kathmandu(timestamp)
    val time = writeTime(at, language)
    val ad = "${dayAndMonth(at.toLocalDate(), language)}, $time"
    val nepali = (if (bs) formatBs(at.toLocalDate(), language) else null) ?: return ad
    return if (language == Language.NE) "$nepali, $time" else "$ad ($nepali)"
}

/** The date in Nepal, "27 Dec 2026". */
fun formatDate(timestamp: String, language: Language): String {
    val date = kathmanduDay(timestamp)
    return when (language) {
        Language.EN -> "${dayAndMonth(date, language)} ${date.year}"
        Language.NE -> "${digits(date.year.toString(), language)} ${dayAndMonth(date, language)}"
    }
}
