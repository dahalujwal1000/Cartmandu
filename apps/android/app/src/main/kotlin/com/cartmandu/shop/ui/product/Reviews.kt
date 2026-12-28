package com.cartmandu.shop.ui.product

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.data.Load
import com.cartmandu.shop.data.RatingSummary
import com.cartmandu.shop.data.Review
import com.cartmandu.shop.rules.formatDate
import com.cartmandu.shop.rules.formatNumber
import com.cartmandu.shop.rules.formatRating
import com.cartmandu.shop.ui.parts.Photo
import com.cartmandu.shop.ui.parts.QuietButton
import com.cartmandu.shop.ui.parts.SectionTitle
import com.cartmandu.shop.ui.parts.WaitingBox
import com.cartmandu.shop.ui.parts.arriving
import com.cartmandu.shop.ui.parts.rememberArrival
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

private const val MOST_STARS = 5

/** The average, how many gave each number of stars, and what they wrote. */
@Composable
fun Reviews(model: ProductModel) {
    val t = LocalTexts.current
    val arrival = rememberArrival(model.reviews.state is Load.Waiting)
    SectionTitle(t("reviews.title"))
    when (val state = model.reviews.state) {
        Load.Waiting -> WaitingBox(Modifier.fillMaxWidth().height(96.dp))
        is Load.Failed -> Text(t("reviews.loadError"), style = Shop.type.lead, color = Colours.inkSoft)
        is Load.Ready -> Column(Modifier.arriving(arrival), Arrangement.spacedBy(12.dp)) {
            if (state.value.isEmpty()) {
                Text(t("reviews.none"), style = Shop.type.lead, color = Colours.inkSoft)
                return@Column
            }
            model.rating?.let { Summary(it) }
            state.value.forEach { review ->
                HorizontalDivider(color = Colours.rule)
                Item(review)
            }
            if (model.reviews.hasMore) {
                QuietButton(t("reviews.more"), model.reviews::more, Modifier.fillMaxWidth())
            }
            if (model.reviews.moreFailed) Text(t("reviews.loadError"), style = Shop.type.lead, color = Colours.madder)
        }
    }
}

@Composable
private fun Summary(rating: RatingSummary) {
    val t = LocalTexts.current
    val average = rating.average ?: return
    Row(horizontalArrangement = Arrangement.spacedBy(20.dp), verticalAlignment = Alignment.CenterVertically) {
        Column {
            Text(formatRating(average, t.language), style = Shop.type.bigPrice)
            Stars(average.toInt(), t("reviews.outOf5", "rating" to formatRating(average, t.language)))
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
private fun Stars(count: Int, spoken: String) {
    Row(Modifier.clearAndSetSemantics { contentDescription = spoken }) {
        for (i in 1..MOST_STARS) {
            val tint = if (i <= count) Colours.goldStar else Colours.rule
            Icon(Icons.star, contentDescription = null, tint = tint, modifier = Modifier.size(17.dp))
        }
    }
}

@Composable
private fun Item(review: Review) {
    val t = LocalTexts.current
    Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), itemVerticalAlignment = Alignment.CenterVertically) {
            Stars(review.rating, t("reviews.ratedOf5", "count" to review.rating))
            review.title?.let { Text(it, style = Shop.type.label) }
        }
        val facts = listOfNotNull(
            review.authorName,
            t("reviews.verified").takeIf { review.verifiedPurchase },
            formatDate(review.createdAt, t.language),
            review.size?.let { t("reviews.fit.size", "size" to it) },
        )
        Text(facts.joinToString(" · "), style = Shop.type.small, color = Colours.inkSoft)
        Text(review.body, style = Shop.type.lead)
        if (review.photos.isNotEmpty()) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                for (photo in review.photos) Photo(photo, Modifier.size(72.dp).clip(Corners.small), name = photo.alt)
            }
        }
        review.sellerReply?.let {
            Column(Modifier.background(Colours.goldPale, Corners.small).padding(10.dp)) {
                Text(t("reviews.replyFrom", "shop" to it.shopName), style = Shop.type.smallBold)
                Text(it.body, style = Shop.type.lead)
            }
        }
    }
}
