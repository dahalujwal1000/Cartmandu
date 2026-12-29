package com.cartmandu.shop.ui.product

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.data.PricePoint
import com.cartmandu.shop.rules.formatDay
import com.cartmandu.shop.rules.formatNpr
import com.cartmandu.shop.rules.priceTicks
import com.cartmandu.shop.ui.parts.SectionTitle
import com.cartmandu.shop.ui.parts.Tile
import com.cartmandu.shop.ui.parts.WholeWords
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

/** The lowest price of each day as a line with steps, on a scale of round amounts. The three numbers
 *  under it say the same in words, so a screen reader skips the drawing. */
@Composable
fun PriceHistory(points: List<PricePoint>) {
    val t = LocalTexts.current
    val prices = points.map { it.pricePaisa }
    val money = { paisa: Long -> formatNpr(paisa, t.language) }
    SectionTitle(t("catalog.priceHistory"))
    Tile {
        Column(Modifier.padding(14.dp), Arrangement.spacedBy(10.dp)) {
            val measurer = rememberTextMeasurer()
            val style = Shop.type.small.copy(color = Colours.inkSoft)
            Canvas(Modifier.fillMaxWidth().height(116.dp).clearAndSetSemantics {}) {
                drawPrices(prices, measurer, style, money)
            }
            Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween) {
                Text(formatDay(points.first().day, t.language), style = Shop.type.small, color = Colours.inkSoft)
                if (points.size > 1) {
                    Text(formatDay(points.last().day, t.language), style = Shop.type.small, color = Colours.inkSoft)
                }
            }
            FlowRow(Modifier.fillMaxWidth(), Arrangement.spacedBy(8.dp), Arrangement.spacedBy(8.dp)) {
                Figure(t("catalog.priceNow"), money(prices.last()), Modifier.weight(1f))
                Figure(t("catalog.priceLow"), money(prices.min()), Modifier.weight(1f))
                Figure(t("catalog.priceHigh"), money(prices.max()), Modifier.weight(1f))
            }
            Text(t("catalog.priceHistoryNote"), style = Shop.type.small, color = Colours.inkSoft)
        }
    }
}

@Composable
private fun Figure(name: String, value: String, modifier: Modifier) {
    Column(modifier.semantics(mergeDescendants = true) {}) {
        Text(name, style = Shop.type.small, color = Colours.inkFaint, autoSize = WholeWords(Shop.type.small.fontSize))
        Text(value, style = Shop.type.label, autoSize = WholeWords(Shop.type.label.fontSize))
    }
}

/** The amounts stand left of their lines; a price holds until the next change. */
private fun DrawScope.drawPrices(prices: List<Long>, measurer: TextMeasurer, style: TextStyle, money: (Long) -> String) {
    val ticks = priceTicks(prices)
    val names = ticks.map { measurer.measure(money(it), style) }
    val textHeight = names.first().size.height.toFloat()
    val dot = 5.dp.toPx()
    val left = names.maxOf { it.size.width } + 10.dp.toPx()
    val right = size.width - dot
    val top = textHeight / 2
    val bottom = size.height - textHeight / 2
    fun y(price: Long) = bottom - (price - ticks.first()).toFloat() / (ticks.last() - ticks.first()) * (bottom - top)
    fun x(i: Int) = left + (right - left) * i / (prices.size - 1).coerceAtLeast(1)

    ticks.forEachIndexed { i, tick ->
        drawLine(Colours.rule, Offset(left, y(tick)), Offset(size.width, y(tick)), 1.dp.toPx())
        val name = names[i]
        drawText(name, topLeft = Offset(left - 10.dp.toPx() - name.size.width, y(tick) - name.size.height / 2f))
    }
    val line = Path().apply {
        moveTo(x(0), y(prices.first()))
        for (i in 1..prices.lastIndex) {
            lineTo(x(i), y(prices[i - 1]))
            lineTo(x(i), y(prices[i]))
        }
    }
    drawPath(line, Colours.navyAction, style = Stroke(2.dp.toPx(), join = StrokeJoin.Round))
    val end = Offset(x(prices.lastIndex), y(prices.last()))
    drawCircle(Colours.white, dot + 2.dp.toPx(), end)
    drawCircle(Colours.navyAction, dot, end)
}
