package com.cartmandu.shop.rules

import com.cartmandu.shop.data.CategoryRef
import com.cartmandu.shop.data.ProductDetail
import com.cartmandu.shop.data.Variant
import kotlin.math.abs
import kotlin.math.min
import kotlin.math.roundToInt

/*
 * What each size of a product fits: the website's sizeChart.ts once more. SharedRulesTest and the
 * website's own test read the same examples.
 */

/** What is measured, and the [least] in cm that any adult has. A smaller number was read in inches. */
enum class Measure(val key: String, val least: Int) {
    FOOT("foot", least = 15),
    CHEST("chest", least = 60),
    BUST("bust", least = 60),
    WAIST("waist", least = 50),
}

/** [size] as the order shows it, "EU 41", and [label] as the choice does, "41". It fits a body measure
 *  [from]..[to] in cm. */
data class SizeRow(
    val variant: Variant,
    val size: String,
    val label: String,
    val from: Double,
    val to: Double,
    val uk: Double?,
) {
    val soldOut: Boolean get() = variant.offers.none { it.stock > 0 }
}

/** A number below [least], in cm, was read off a tape in inches. */
data class SizeChart(val measure: Measure, val rows: List<SizeRow>, val least: Int)

const val CM_PER_INCH = 2.54

private class Fits(val label: String, val from: Double, val to: Double, val uk: Double? = null)

// Letter sizes by chest (men) and bust (women) in cm: EN 13402-3, as in data/data_sources.md.
private val CHESTS = mapOf(
    "XS" to (78 to 86),
    "S" to (86 to 94),
    "M" to (94 to 102),
    "L" to (102 to 110),
    "XL" to (110 to 118),
    "XXL" to (118 to 129),
    "3XL" to (129 to 141),
)
private val BUSTS = mapOf(
    "XS" to (74 to 82),
    "S" to (82 to 90),
    "M" to (90 to 98),
    "L" to (98 to 107),
    "XL" to (107 to 119),
    "XXL" to (119 to 131),
    "3XL" to (131 to 143),
)

private val EU_SHOE = Regex("""EU ([0-9]{2}(?:\.5)?)""")
private val WAIST_INCHES = Regex("""[0-9]{2}""")
private const val KIDS = "kids-fashion"

/** A baby's foot is 9 cm, and 9 inches are more than any child's. */
private const val LEAST_CHILDS_FOOT = 9
private val FASHION = setOf("mens-fashion", "womens-fashion")

/** Paris points: size = 3/2 x foot length + 2, so this is the longest foot a size takes. */
private fun footOf(eu: Double) = (eu - 2) / 1.5

/** UK adult size = 3 x foot length in inches - 23, to the half size. */
private fun ukOf(foot: Double) = ((3 * foot / CM_PER_INCH - 23) * 2).roundToInt() / 2.0

/** Children have UK sizes of their own, which this formula doesn't give, so theirs has none. */
private fun shoes(sizes: List<String>, forChildren: Boolean): List<Fits>? {
    val numbers = sizes.map { EU_SHOE.matchEntire(it)?.groupValues?.get(1) ?: return null }
    return numbers.map {
        val eu = it.toDouble()
        val to = footOf(eu)
        Fits(it, footOf(eu - 1), to, if (forChildren) null else ukOf(to))
    }
}

private fun jeans(sizes: List<String>): List<Fits>? {
    if (!sizes.all(WAIST_INCHES::matches)) return null
    val inches = sizes.map(String::toInt)
    val half = min(2, inches.zipWithNext { a, b -> abs(b - a) }.minOrNull() ?: 2) / 2.0
    return inches.map { Fits("$it", (it - half) * CM_PER_INCH, (it + half) * CM_PER_INCH) }
}

private fun clothes(sizes: List<String>, letters: Map<String, Pair<Int, Int>>): List<Fits>? =
    sizes.map { size ->
        val (from, to) = letters[size] ?: return null
        Fits(size, from.toDouble(), to.toDouble())
    }

/** Clothes for men or women. Only there is a plain number, such as 32, the waist in inches. */
fun isGarment(category: CategoryRef, parent: CategoryRef?): Boolean =
    parent?.slug in FASHION && "footwear" !in category.slug

/** What each size of this product fits; null if its sizes are not ones with a known measure. */
fun sizeChart(product: ProductDetail): SizeChart? {
    val variants = product.variants.ifEmpty { return null }
    val sizes = variants.map { it.attributes["size"]?.content ?: return null }
    val forChildren = product.parentCategory?.slug == KIDS
    val (measure, fits) = shoes(sizes, forChildren)?.let { Measure.FOOT to it }
        ?: jeans(sizes)?.takeIf { isGarment(product.category, product.parentCategory) }?.let { Measure.WAIST to it }
        ?: when (product.parentCategory?.slug) {
            "mens-fashion" -> clothes(sizes, CHESTS)?.let { Measure.CHEST to it }
            "womens-fashion" -> clothes(sizes, BUSTS)?.let { Measure.BUST to it }
            else -> null
        }
        ?: return null
    val rows = fits.mapIndexed { i, fit -> SizeRow(variants[i], sizes[i], fit.label, fit.from, fit.to, fit.uk) }
    val least = if (measure == Measure.FOOT && forChildren) LEAST_CHILDS_FOOT else measure.least
    return SizeChart(measure, rows.sortedBy { it.to }, least)
}

/** The size for a measure, or that every size here is smaller or larger than needed. */
sealed interface SizeFound {
    data class Take(val row: SizeRow) : SizeFound

    /** No size here fits this measure: it is [smaller] than all of them, or larger. */
    data class None(val smaller: Boolean) : SizeFound
}

fun sizeFor(chart: SizeChart, cm: Double): SizeFound {
    if (cm < chart.rows.first().from) return SizeFound.None(smaller = true)
    // A foot may fill its size. A chest on the border between two sizes takes the larger one.
    val row = chart.rows.firstOrNull { if (chart.measure == Measure.FOOT) cm <= it.to else cm < it.to }
    return if (row == null) SizeFound.None(smaller = false) else SizeFound.Take(row)
}

/** [inches] as typed, if it was that. */
data class Measured(val cm: Double, val inches: Double?)

private val TYPED_MEASURE = Regex("""[0-9]{1,3}(\.[0-9]{0,2})?""")

/** A measure as people type it: cm or inches, a comma or a point, English or Nepali digits. */
fun inCentimetres(chart: SizeChart, text: String): Measured? {
    val plain = latinDigits(text.trim()).replaceFirst(',', '.')
    if (!TYPED_MEASURE.matches(plain)) return null
    val value = plain.toDouble()
    return when {
        value == 0.0 -> null
        value < chart.least -> Measured((value * CM_PER_INCH * 10).roundToInt() / 10.0, inches = value)
        else -> Measured(value, inches = null)
    }
}
