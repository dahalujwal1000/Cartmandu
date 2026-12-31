package com.cartmandu.shop.ui.reviews

import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.data.Load
import com.cartmandu.shop.data.ProductDetail
import com.cartmandu.shop.data.RatingSummary
import com.cartmandu.shop.data.Review
import com.cartmandu.shop.rules.MOST_STARS
import com.cartmandu.shop.rules.formatDate
import com.cartmandu.shop.rules.formatNumber
import com.cartmandu.shop.rules.sizeName
import com.cartmandu.shop.texts.Texts
import com.cartmandu.shop.texts.reviewProblem
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.parts.Chip
import com.cartmandu.shop.ui.parts.ChoiceSheet
import com.cartmandu.shop.ui.parts.LocalNotices
import com.cartmandu.shop.ui.parts.QuietButton
import com.cartmandu.shop.ui.parts.SIDE
import com.cartmandu.shop.ui.parts.SectionTitle
import com.cartmandu.shop.ui.parts.WaitingBox
import com.cartmandu.shop.ui.parts.arriving
import com.cartmandu.shop.ui.parts.outOfMargin
import com.cartmandu.shop.ui.parts.rememberArrival
import com.cartmandu.shop.ui.product.PhotoRow
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

private const val OLD_LIST = 0.5f

/** The average and how many gave each number of stars, one's own review, and what others wrote. */
@Composable
fun Reviews(list: ReviewList, product: ProductDetail, go: Go) {
    val t = LocalTexts.current
    val arrival = rememberArrival(list.items.state is Load.Waiting)
    SectionTitle(t("reviews.title"))
    when (val state = list.items.state) {
        Load.Waiting -> WaitingBox(Modifier.fillMaxWidth().height(96.dp))
        is Load.Failed -> Text(t("reviews.loadError"), style = Shop.type.lead, color = Colours.inkSoft)
        is Load.Ready -> Column(Modifier.arriving(arrival), Arrangement.spacedBy(12.dp)) {
            val rating = list.summary?.takeIf { it.count > 0 }
            if (rating == null) Text(t("reviews.none"), style = Shop.type.lead, color = Colours.inkSoft) else Summary(rating)
            YourReview(list, product, go)
            if (rating == null) return@Column
            if (rating.count > 1) Choices(list, rating)
            Column(Modifier.alpha(if (list.items.outdated) OLD_LIST else 1f), Arrangement.spacedBy(12.dp)) {
                state.value.forEachIndexed { i, review ->
                    if (i > 0) HorizontalDivider(color = Colours.rule)
                    Item(list, review)
                }
            }
            if (list.items.hasMore) QuietButton(t("reviews.more"), list.items::more, Modifier.fillMaxWidth())
            if (list.items.moreFailed) Text(t("reviews.loadError"), style = Shop.type.lead, color = Colours.madder)
        }
    }
    val notices = LocalNotices.current
    val problem = list.voting.error
    LaunchedEffect(problem) { if (problem != null) notices.say(t(reviewProblem(problem))) }
}

/** The order of the reviews, and only those with some number of stars, from edge to edge. */
@Composable
private fun Choices(list: ReviewList, rating: RatingSummary) {
    val t = LocalTexts.current
    var sorting by rememberSaveable { mutableStateOf(false) }
    Row(
        Modifier.outOfMargin(SIDE).horizontalScroll(rememberScrollState()).padding(horizontal = SIDE),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Chip(sortWords(list.sort, t), { sorting = true }, icon = Icons.arrowDown)
        for (stars in MOST_STARS downTo 1) {
            val count = rating.stars.getOrElse(stars - 1) { 0 }
            if (count == 0) continue
            val words = "${t("reviews.starsShort", "count" to stars)} (${formatNumber(count.toLong(), t.language)})"
            Chip(words, { list.only(stars) }, selected = list.stars == stars)
        }
    }
    list.stars?.let {
        Text(
            t("reviews.filtered", "count" to list.total, "stars" to it),
            style = Shop.type.lead,
            color = Colours.inkSoft,
            modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
        )
    }
    if (sorting) {
        ChoiceSheet(
            title = t("reviews.sortLabel"),
            options = REVIEW_SORTS.map { it to sortWords(it, t) },
            chosen = list.sort,
            onChoose = { list.sortBy(it); sorting = false },
            onClose = { sorting = false },
        )
    }
}

private fun sortWords(sort: String, t: Texts) = t(if (sort == REVIEW_SORTS.first()) "reviews.sortHelpful" else "reviews.sortRecent")

@Composable
private fun Item(list: ReviewList, review: Review) {
    val t = LocalTexts.current
    val own = review.id == list.mine.value?.review?.id
    Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), itemVerticalAlignment = Alignment.CenterVertically) {
            Stars(review.rating.toDouble(), t("reviews.ratedOf5", "count" to review.rating))
            review.title?.let { Text(it, style = Shop.type.label) }
        }
        val edited = if (review.editedAt == null) "" else " " + t("reviews.edited")
        val facts = listOfNotNull(
            if (own) t("reviews.you") else review.authorName,
            t("reviews.verified").takeIf { review.verifiedPurchase },
            formatDate(review.createdAt, t.language) + edited,
        )
        Text(facts.joinToString(" · "), style = Shop.type.small, color = Colours.inkSoft)
        review.size?.let { size ->
            val fit = listOfNotNull(t("reviews.fit.size", "size" to sizeName(size, t)), review.fit?.let { t("reviews.fit.$it") })
            Text(fit.joinToString(" · "), style = Shop.type.small, color = Colours.inkSoft)
        }
        Text(review.body, style = Shop.type.lead)
        PhotoRow(review.photos.mapIndexed { i, photo -> photo.copy(alt = t("reviews.photoAlt", "number" to i + 1)) })
        review.sellerReply?.let {
            Column(Modifier.background(Colours.goldPale, Corners.small).padding(10.dp)) {
                Text(t("reviews.replyFrom", "shop" to it.shopName), style = Shop.type.smallBold)
                Text(it.body, style = Shop.type.lead)
            }
        }
        Helped(list, review, canVote = list.mine.value != null && !own)
    }
}

/** Whether it helped others, and whether it helped this buyer. */
@Composable
private fun Helped(list: ReviewList, review: Review, canVote: Boolean) {
    val t = LocalTexts.current
    val helpful = list.helpful(review)
    if (!canVote && helpful.helpfulCount == 0) return
    FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp), itemVerticalAlignment = Alignment.CenterVertically) {
        if (canVote) {
            val words = t(if (helpful.voted) "reviews.helpfulMarked" else "reviews.helpful")
            Chip(words, { list.vote(review) }, selected = helpful.voted, icon = Icons.thumb)
        }
        if (helpful.helpfulCount > 0) {
            Text(
                t("reviews.helpfulCount", "count" to helpful.helpfulCount),
                style = Shop.type.small,
                color = Colours.inkSoft,
            )
        }
    }
}
