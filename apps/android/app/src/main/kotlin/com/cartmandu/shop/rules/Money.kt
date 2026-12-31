package com.cartmandu.shop.rules

/** The two languages of the shop. [code] is the one the website and the server use. */
enum class Language(val code: String) {
    EN("en"),
    NE("ne"),
}

private const val PAISA = 100L
private const val PERCENT = 100
private const val NEPALI_ZERO = '०'

/** Savings smaller than this are noise, not a deal, so they are not shown as a discount. */
private const val MIN_DISCOUNT_PERCENT = 5

/** 0-9 in the reader's own digits. */
fun digits(text: String, language: Language): String = when (language) {
    Language.EN -> text
    Language.NE -> buildString(text.length) {
        for (c in text) append(if (c in '0'..'9') NEPALI_ZERO + (c - '0') else c)
    }
}

/** What was typed in Nepali digits, in English ones. */
fun latinDigits(text: String): String = buildString(text.length) {
    for (c in text) append(if (c in NEPALI_ZERO..NEPALI_ZERO + 9) '0' + (c - NEPALI_ZERO) else c)
}

/** Groups as Nepal does: the last three, then pairs (1,27,375). */
private fun grouped(value: Long): String {
    val all = value.toString()
    val sign = if (all.startsWith('-')) "-" else ""
    val plain = all.removePrefix("-")
    if (plain.length <= 3) return all
    val pairs = plain.dropLast(3).reversed().chunked(2).joinToString(",").reversed()
    return "$sign$pairs,${plain.takeLast(3)}"
}

/** Plain counts (items, sellers) in the same digits as prices. */
fun formatNumber(value: Long, language: Language): String = digits(grouped(value), language)

/** Money comes from the server as whole paisa. Whole rupees stay short ("Rs. 330"), paisa always
 *  show both digits ("Rs. 313.50"). Never through a float. */
fun formatNpr(paisa: Long, language: Language): String {
    val rest = paisa % PAISA
    val amount = grouped(paisa / PAISA) + if (rest == 0L) "" else ".%02d".format(null, rest)
    return (if (language == Language.NE) "रु. " else "Rs. ") + digits(amount, language)
}

/** What is saved against the printed price, rounded down; null when it is not worth showing. */
fun discountPercent(pricePaisa: Long, mrpPaisa: Long?): Int? {
    if (mrpPaisa == null || mrpPaisa <= 0 || pricePaisa >= mrpPaisa) return null
    val percent = ((mrpPaisa - pricePaisa) * PERCENT / mrpPaisa).toInt()
    return percent.takeIf { it >= MIN_DISCOUNT_PERCENT }
}

private val TYPED_AMOUNT = Regex("""[0-9]{1,9}(\.[0-9]{1,2})?""")

/** An amount as a person types it ("1,250.50") in paisa; null if it is not one. */
fun parseNpr(text: String): Long? {
    val value = text.trim().replace(",", "")
    if (!TYPED_AMOUNT.matches(value)) return null
    val part = value.substringAfter('.', "").padEnd(2, '0')
    return value.substringBefore('.').toLong() * PAISA + part.toLong()
}

/** What is wrong with a range of prices as typed, as the key of a text; null when it can be asked for. Either
 *  end may be empty. */
fun priceRangeProblem(min: String, max: String): String? {
    val (from, to) = listOf(min, max).map(::parseNpr)
    return when {
        (min.isNotBlank() && from == null) || (max.isNotBlank() && to == null) -> "app.priceUnclear"
        from != null && to != null && from > to -> "catalog.priceOrder"
        else -> null
    }
}

/** Paisa as a plain amount for a field: 199950 becomes "1999.50". */
fun nprInput(paisa: Long): String {
    val rest = paisa % PAISA
    return "${paisa / PAISA}" + if (rest == 0L) "" else ".%02d".format(null, rest)
}

/** An average of stars with one decimal at most: "4.5", "4". */
fun formatRating(average: Double, language: Language): String =
    digits("%.1f".format(null, average).removeSuffix(".0"), language)

/** A measure as it is, without zeros at its end: "25.4", "10". */
fun formatMeasure(value: Double, language: Language): String =
    digits(value.toBigDecimal().stripTrailingZeros().toPlainString(), language)

/** Always with one decimal, for a column of measures: "26.0". */
fun formatTenths(value: Double, language: Language): String = digits("%.1f".format(null, value), language)
