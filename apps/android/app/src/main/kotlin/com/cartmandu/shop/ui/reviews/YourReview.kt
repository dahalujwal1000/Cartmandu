package com.cartmandu.shop.ui.reviews

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.data.HELD
import com.cartmandu.shop.data.PUBLISHED
import com.cartmandu.shop.data.ProductDetail
import com.cartmandu.shop.data.Review
import com.cartmandu.shop.texts.reviewProblem
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.parts.MainButton
import com.cartmandu.shop.ui.parts.Note
import com.cartmandu.shop.ui.parts.Part
import com.cartmandu.shop.ui.parts.QuietButton
import com.cartmandu.shop.ui.parts.Sheet
import com.cartmandu.shop.ui.parts.Tile
import com.cartmandu.shop.ui.parts.Tone
import com.cartmandu.shop.ui.parts.WordButton
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

/** What this visitor may do: sign in, write a review, or change their own. */
@Composable
fun YourReview(list: ReviewList, product: ProductDetail, go: Go) {
    val t = LocalTexts.current
    val session = LocalShop.current.session
    if (session.user == null) {
        // Until the phone knows who is there, nobody is asked to sign in.
        if (!session.known) return
        Part(title = null) {
            Text(t("reviews.signInPrompt"), style = Shop.type.lead)
            QuietButton(t("auth.login.link"), { go(Route.SignIn()) }, Modifier.fillMaxWidth())
        }
        return
    }
    val mine = list.mine.value ?: return
    val write = { go(Route.Review(product.slug, product.nameEn, product.nameNe)) }
    when {
        mine.review != null -> Written(list, mine.review, onEdit = write)
        mine.canReview -> Part(title = null) {
            Text(t("reviews.youBought"), style = Shop.type.lead)
            QuietButton(t("reviews.write"), write, Modifier.fillMaxWidth())
        }
        else -> Text(t("reviews.onlyBuyers"), style = Shop.type.small, color = Colours.inkSoft)
    }
}

@Composable
private fun Written(list: ReviewList, review: Review, onEdit: () -> Unit) {
    val t = LocalTexts.current
    var deleting by rememberSaveable { mutableStateOf(false) }
    Tile {
        Column(Modifier.padding(14.dp), Arrangement.spacedBy(8.dp)) {
            Text(t("reviews.yours"), style = Shop.type.bodyBold)
            Stars(review.rating.toDouble(), t("reviews.ratedOf5", "count" to review.rating))
            if (review.status != PUBLISHED) {
                Note(t(if (review.status == HELD) "reviews.heldNote" else "reviews.hiddenNote"), Tone.LOOK)
            }
        }
        HorizontalDivider(color = Colours.rule)
        FlowRow(Modifier.fillMaxWidth().padding(horizontal = 4.dp)) {
            WordButton(t("reviews.edit"), onEdit)
            WordButton(t("reviews.delete"), { deleting = true })
        }
    }
    if (deleting) DeleteSheet(list, review) { deleting = false }
}

/** Asks once more, because it can't be undone. */
@Composable
private fun DeleteSheet(list: ReviewList, review: Review, onClose: () -> Unit) {
    val t = LocalTexts.current
    Sheet(t("reviews.deleteConfirm"), onClose) {
        Column(Modifier.padding(start = 20.dp, end = 20.dp, bottom = 16.dp), Arrangement.spacedBy(10.dp)) {
            list.deleting.error?.let { Note(t(reviewProblem(it)), Tone.BAD) }
            MainButton(
                t("reviews.deleteYes"),
                { list.delete(review, onClose) },
                Modifier.fillMaxWidth(),
                enabled = !list.deleting.running,
            )
            QuietButton(t("reviews.deleteNo"), onClose, Modifier.fillMaxWidth())
        }
    }
}
