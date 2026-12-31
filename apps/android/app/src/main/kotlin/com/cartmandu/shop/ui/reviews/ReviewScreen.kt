package com.cartmandu.shop.ui.reviews

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.cartmandu.shop.ShopContainer
import com.cartmandu.shop.data.HELD
import com.cartmandu.shop.data.Load
import com.cartmandu.shop.data.Loader
import com.cartmandu.shop.data.Media
import com.cartmandu.shop.data.MyReview
import com.cartmandu.shop.data.Review
import com.cartmandu.shop.data.ReviewInput
import com.cartmandu.shop.data.Task
import com.cartmandu.shop.data.value
import com.cartmandu.shop.rules.MOST_STARS
import com.cartmandu.shop.rules.sizeName
import com.cartmandu.shop.texts.reviewProblem
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.parts.Chip
import com.cartmandu.shop.ui.parts.EmptyState
import com.cartmandu.shop.ui.parts.FailedState
import com.cartmandu.shop.ui.parts.Field
import com.cartmandu.shop.ui.parts.FormColumn
import com.cartmandu.shop.ui.parts.LocalNotices
import com.cartmandu.shop.ui.parts.MainButton
import com.cartmandu.shop.ui.parts.Note
import com.cartmandu.shop.ui.parts.OwnPage
import com.cartmandu.shop.ui.parts.PhotoPicker
import com.cartmandu.shop.ui.parts.PhotoTray
import com.cartmandu.shop.ui.parts.SIDE
import com.cartmandu.shop.ui.parts.Tone
import com.cartmandu.shop.ui.parts.TrayPhoto
import com.cartmandu.shop.ui.parts.WaitingBox
import com.cartmandu.shop.ui.parts.WaitingNote
import com.cartmandu.shop.ui.parts.gives
import com.cartmandu.shop.ui.parts.keys
import com.cartmandu.shop.ui.parts.rememberTouch
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

private const val MOST_PHOTOS = 3
private const val LONGEST_TITLE = 120
private const val SHORTEST = 10
private const val LONGEST = 2000
private val STAR = 36.dp

/** Room for the finger around a star. The first one still begins where the words do. */
private val STAR_SIDE = 8.dp
private val FITS = listOf("small", "right", "large")

/** One's own review of a product: a new one, or the one that is there already. */
class ReviewModel(private val shop: ShopContainer, kept: SavedStateHandle, private val slug: String) : ViewModel() {
    val photos = PhotoTray(viewModelScope, kept, MOST_PHOTOS) { shop.photos.forReview(it) }

    val mine = Loader(viewModelScope, keptFirst = false) {
        shop.reviews.mine(slug).also { found ->
            val known = found.review?.photos.orEmpty()
            photos.show(known.mapNotNull { photo -> photo.mediaId?.let { TrayPhoto(Media(it, shop.api.address(photo.thumb))) } })
        }
    }.load()

    val sending = Task(viewModelScope)

    /** [write] gets the photos that have arrived at the shop. */
    fun send(state: MyReview, write: (photoIds: List<String>) -> ReviewInput, onDone: (Review) -> Unit) = sending.start {
        onDone(shop.reviews.send(slug, state.review, write(photos.ids), sized = state.size != null))
    }
}

@Composable
fun ReviewScreen(model: ReviewModel, route: Route.Review, go: Go, onBack: () -> Unit) {
    val t = LocalTexts.current
    val state = model.mine.state
    val title = t(if (state.value?.review == null) "reviews.write" else "reviews.editTitle")
    OwnPage(title, onBack, Icons.star, t("reviews.signInPrompt"), go) {
        when (state) {
            Load.Waiting -> Column(Modifier.padding(SIDE)) {
                WaitingBox(Modifier.fillMaxWidth().height(320.dp))
                WaitingNote()
            }
            is Load.Failed -> FailedState(state.error, { model.mine.load() })
            is Load.Ready -> if (state.value.review == null && !state.value.canReview) {
                EmptyState(Icons.star, t("reviews.onlyBuyers"))
            } else {
                FormColumn {
                    Text(t.productName(route.nameEn, route.nameNe), style = Shop.type.section)
                    Form(model, state.value, onBack)
                }
            }
        }
    }
}

@Composable
private fun Form(model: ReviewModel, mine: MyReview, onBack: () -> Unit) {
    val t = LocalTexts.current
    val notices = LocalNotices.current
    val old = mine.review
    var stars by rememberSaveable { mutableIntStateOf(old?.rating ?: 0) }
    var fit by rememberSaveable { mutableStateOf(old?.fit) }
    var title by rememberSaveable { mutableStateOf(old?.title.orEmpty()) }
    var body by rememberSaveable { mutableStateOf(old?.body.orEmpty()) }
    var asked by rememberSaveable { mutableStateOf(false) }
    val length = body.trim().length
    val rightLength = length in SHORTEST..LONGEST
    val send = {
        asked = true
        if (stars > 0 && rightLength) {
            model.send(mine, { ReviewInput(stars, title.trim(), body.trim(), it, fit) }) { sent ->
                notices.say(t(if (sent.status == HELD) "reviews.heldNote" else "app.reviewSent"))
                onBack()
            }
        }
    }
    StarChoice(stars) { stars = it }
    if (asked && stars == 0) Note(t("reviews.validation.rating"), Tone.BAD)
    mine.size?.let { FitChoice(it, fit) { chosen -> fit = chosen.takeIf { chosen != fit } } }
    val optional = t("reviews.optional")
    Field("${t("reviews.titleLabel")} $optional", title, { title = it.take(LONGEST_TITLE) }, keyboard = keys(sentences = true))
    Field(
        t("reviews.bodyLabel"),
        body,
        { body = it.take(LONGEST) },
        error = if (asked && !rightLength) t("reviews.validation.body") else null,
        hint = t("reviews.bodyHint", "count" to length, "max" to LONGEST),
        lines = 5,
    )
    PhotoPicker(model.photos, t("reviews.photosLabel"))
    model.sending.error?.let { Note(t(reviewProblem(it)), Tone.BAD) }
    val words = when {
        model.sending.running -> "reviews.saving"
        old == null -> "reviews.post"
        else -> "reviews.save"
    }
    MainButton(t(words), send, Modifier.fillMaxWidth(), enabled = !model.sending.running && model.photos.sending == null)
}

@Composable
private fun StarChoice(chosen: Int, onChoose: (Int) -> Unit) {
    val t = LocalTexts.current
    val feel = LocalHapticFeedback.current
    Column {
        Text(t("reviews.yourRating"), style = Shop.type.label)
        Row(Modifier.offset(x = -STAR_SIDE).selectableGroup()) {
            for (stars in 1..MOST_STARS) {
                val name = t("reviews.starsLabel", "count" to stars)
                val touch = rememberTouch()
                Box(
                    Modifier.size(STAR + STAR_SIDE * 2).gives(touch)
                        .selectable(stars == chosen, touch, indication = null, role = Role.RadioButton) {
                            feel.performHapticFeedback(HapticFeedbackType.SegmentTick)
                            onChoose(stars)
                        }.semantics { contentDescription = name },
                    Alignment.Center,
                ) {
                    val tint = if (stars <= chosen) Colours.goldStar else Colours.border
                    Icon(Icons.star, contentDescription = null, tint = tint, modifier = Modifier.size(STAR))
                }
            }
        }
    }
}

/** Not needed for a review: a second tap takes the answer back. */
@Composable
private fun FitChoice(size: String, chosen: String?, onChoose: (String) -> Unit) {
    val t = LocalTexts.current
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("${t("reviews.fit.ask", "size" to sizeName(size, t))} ${t("reviews.optional")}", style = Shop.type.label)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            for (fit in FITS) Chip(t("reviews.fit.$fit"), { onChoose(fit) }, selected = fit == chosen)
        }
    }
}
