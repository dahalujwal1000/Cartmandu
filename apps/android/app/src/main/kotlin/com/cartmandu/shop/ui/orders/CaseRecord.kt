package com.cartmandu.shop.ui.orders

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.data.Issue
import com.cartmandu.shop.data.PrivatePhoto
import com.cartmandu.shop.data.ProductImage
import com.cartmandu.shop.rules.formatDateTime
import com.cartmandu.shop.ui.product.PhotoRow
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

/** A return or a report, in order: what the buyer sent, how the item goes back, and the seller's side.
 *  The buyer, the seller and Cartmandu read the same record (ADR 0042). */
@Composable
fun CaseRecord(issue: Issue) {
    val t = LocalTexts.current
    Column(
        Modifier.fillMaxWidth().background(Colours.creamShade, Corners.small).padding(14.dp),
        Arrangement.spacedBy(12.dp),
    ) {
        Entry(t("orders.after.reason.${issue.reason}"), issue.createdAt, issue.details, issue.photos, "reviews.photoAlt")
        if (issue.acceptedAt != null) {
            HorizontalDivider(color = Colours.rule)
            Entry(t("orders.after.accepted"), issue.acceptedAt, issue.acceptNote)
        }
        if (issue.answer != null) {
            HorizontalDivider(color = Colours.rule)
            val answer = issue.answer
            Entry(t("orders.after.sellerSide"), answer.at, answer.text, answer.photos, "orders.after.sellerPhoto")
        }
    }
}

/** [whose]: the text that says who took a photo. */
@Composable
private fun Entry(title: String, at: String, words: String, photos: List<PrivatePhoto> = emptyList(), whose: String = "") {
    val t = LocalTexts.current
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Column {
            Text(title, style = Shop.type.label)
            Text(formatDateTime(at, t.language), style = Shop.type.small, color = Colours.inkSoft)
        }
        if (words.isNotEmpty()) Text(words, style = Shop.type.body)
        PhotoRow(photos.mapIndexed { i, photo -> ProductImage(photo.url, photo.thumb, t(whose, "number" to i + 1)) })
    }
}
