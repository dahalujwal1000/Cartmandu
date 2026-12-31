package com.cartmandu.shop.ui.product

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.data.Variant
import com.cartmandu.shop.rules.CM_PER_INCH
import com.cartmandu.shop.rules.Language
import com.cartmandu.shop.rules.Measure
import com.cartmandu.shop.rules.Measured
import com.cartmandu.shop.rules.SizeChart
import com.cartmandu.shop.rules.SizeFound
import com.cartmandu.shop.rules.SizeRow
import com.cartmandu.shop.rules.formatMeasure
import com.cartmandu.shop.rules.formatNumber
import com.cartmandu.shop.rules.formatTenths
import com.cartmandu.shop.rules.inCentimetres
import com.cartmandu.shop.rules.sizeFor
import com.cartmandu.shop.texts.Texts
import com.cartmandu.shop.ui.parts.Field
import com.cartmandu.shop.ui.parts.MainButton
import com.cartmandu.shop.ui.parts.Sheet
import com.cartmandu.shop.ui.parts.keys
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop
import kotlin.math.roundToLong

/** "102.75", and nobody's chest is longer. */
private const val LONGEST = 6

/** How to measure, which size that is, and all sizes of this product in cm. */
@Composable
fun SizeGuide(chart: SizeChart, onChoose: (Variant) -> Unit, onClose: () -> Unit) {
    val t = LocalTexts.current
    val measure = chart.measure
    var typed by rememberSaveable { mutableStateOf("") }
    val measured = inCentimetres(chart, typed)
    val found = measured?.let { sizeFor(chart, it.cm) }
    Sheet(t("sizeGuide.title"), onClose) {
        Column(
            Modifier.verticalScroll(rememberScrollState()).padding(start = 20.dp, end = 20.dp, bottom = 16.dp),
            Arrangement.spacedBy(14.dp),
        ) {
            Text(t("sizeGuide.how.${measure.key}"), style = Shop.type.lead, color = Colours.inkSoft)
            Field(
                t("sizeGuide.your.${measure.key}"),
                typed,
                { typed = it.take(LONGEST) },
                keyboard = keys(KeyboardType.Decimal, done = true),
            )
            // Always as high as an answer, so that the table under it stays in its place.
            Column(
                Modifier.heightIn(min = 56.dp).semantics { liveRegion = LiveRegionMode.Polite },
                Arrangement.spacedBy(8.dp),
            ) {
                if (found != null) Answer(found, onChoose)
                measured?.inches?.let { Text(converted(it, measured, t), style = Shop.type.small, color = Colours.inkSoft) }
            }
            SizeTable(chart, (found as? SizeFound.Take)?.row)
            Text(t("sizeGuide.note"), style = Shop.type.small, color = Colours.inkSoft)
        }
    }
}

private fun converted(inches: Double, measured: Measured, t: Texts): String =
    t("sizeGuide.inches", "inches" to formatMeasure(inches, t.language), "cm" to formatMeasure(measured.cm, t.language))

@Composable
private fun Answer(found: SizeFound, onChoose: (Variant) -> Unit) {
    val t = LocalTexts.current
    val size = (found as? SizeFound.Take)?.row
    when {
        found is SizeFound.None -> Text(t("sizeGuide.none.${if (found.smaller) "smaller" else "larger"}"), style = Shop.type.label)
        size == null -> Unit
        size.soldOut -> Text(t("sizeGuide.soldOut", "size" to size.size), style = Shop.type.label)
        else -> Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(t("sizeGuide.take", "size" to size.size), Modifier.weight(1f), style = Shop.type.bodyBold)
            MainButton(t("sizeGuide.choose", "size" to size.size), { onChoose(size.variant) })
        }
    }
}

@Composable
private fun SizeTable(chart: SizeChart, found: SizeRow?) {
    val t = LocalTexts.current
    Column {
        TableLine(headings(chart, t), Shop.type.small, Colours.inkSoft)
        for (row in chart.rows) {
            HorizontalDivider(color = Colours.rule)
            TableLine(
                cells(chart, row, t.language),
                if (row == found) Shop.type.label else Shop.type.lead,
                if (row == found) Colours.navyAction else Colours.ink,
                if (row == found) Modifier.background(Colours.navyWash) else Modifier,
            )
        }
    }
}

/** Adults' shoes also say the UK size, clothes the inches on a tape. Jeans are in inches already. */
private fun headings(chart: SizeChart, t: Texts): List<String> {
    val body = t("sizeGuide.column.${chart.measure.key}")
    return when (chart.measure) {
        Measure.FOOT -> listOfNotNull(t("options.sizeEu"), t("sizeGuide.uk").takeIf { chart.rows.any { it.uk != null } }, body)
        Measure.WAIST -> listOf(t("options.sizeWaist"), body)
        Measure.CHEST, Measure.BUST -> listOf(t("options.size"), body, t("sizeGuide.inInches"))
    }
}

private fun cells(chart: SizeChart, row: SizeRow, language: Language): List<String> {
    fun range(unit: Double) = listOf(row.from, row.to).joinToString("–") { formatNumber((it / unit).roundToLong(), language) }
    return when (chart.measure) {
        Measure.FOOT -> listOfNotNull(row.label, row.uk?.let { formatMeasure(it, language) }, formatTenths(row.to, language))
        Measure.WAIST -> listOf(row.label, range(1.0))
        Measure.CHEST, Measure.BUST -> listOf(row.label, range(1.0), range(CM_PER_INCH))
    }
}

@Composable
private fun TableLine(cells: List<String>, style: TextStyle, colour: Color, modifier: Modifier = Modifier) {
    Row(
        modifier.fillMaxWidth().semantics(mergeDescendants = true) {}.padding(horizontal = 10.dp, vertical = 9.dp),
        Arrangement.spacedBy(10.dp),
    ) {
        for (cell in cells) Text(cell, Modifier.weight(1f), style = style, color = colour)
    }
}
