package com.cartmandu.shop.ui.reviews

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.data.RatingSummary
import com.cartmandu.shop.rules.MOST_STARS
import com.cartmandu.shop.rules.formatNumber
import com.cartmandu.shop.rules.formatRating
import com.cartmandu.shop.rules.starFills
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

/** The average, and how many gave each number of stars. */
@Composable
fun Summary(rating: RatingSummary) {
    val t = LocalTexts.current
    val average = rating.average ?: return
    Row(horizontalArrangement = Arrangement.spacedBy(20.dp), verticalAlignment = Alignment.CenterVertically) {
        Column {
            Text(formatRating(average, t.language), style = Shop.type.bigPrice)
            Stars(average, t("reviews.outOf5", "rating" to formatRating(average, t.language)))
            Text(t("reviews.basedOn", "count" to rating.count), style = Shop.type.small, color = Colours.inkSoft)
        }
        Column(Modifier.weight(1f), Arrangement.spacedBy(2.dp)) {
            for (stars in MOST_STARS downTo 1) Share(stars, rating.stars.getOrElse(stars - 1) { 0 }, rating.count)
        }
    }
}

/** One row of the summary: how many of all gave this number of stars. */
@Composable
private fun Share(stars: Int, count: Int, all: Int) {
    val t = LocalTexts.current
    val spoken = t("reviews.starCount", "count" to count, "stars" to stars)
    Row(
        Modifier.clearAndSetSemantics { contentDescription = spoken },
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(formatNumber(stars.toLong(), t.language), style = Shop.type.small, color = Colours.inkSoft)
        Box(Modifier.weight(1f).height(7.dp).clip(Corners.pill).background(Colours.creamShade)) {
            val share = if (all == 0) 0f else count.toFloat() / all
            Box(Modifier.fillMaxHeight().fillMaxWidth(share).background(Colours.goldStar, Corners.pill))
        }
        Text(formatNumber(count.toLong(), t.language), Modifier.width(26.dp), style = Shop.type.small, color = Colours.inkSoft)
    }
}

@Composable
fun Stars(rating: Double, spoken: String) {
    Row(Modifier.clearAndSetSemantics { contentDescription = spoken }) {
        for (fill in starFills(rating)) {
            Box(Modifier.size(17.dp)) {
                Icon(Icons.star, contentDescription = null, tint = Colours.rule)
                val part = Modifier.drawWithContent { clipRect(right = size.width * fill) { this@drawWithContent.drawContent() } }
                if (fill > 0f) Icon(Icons.star, contentDescription = null, tint = Colours.goldStar, modifier = part)
            }
        }
    }
}
