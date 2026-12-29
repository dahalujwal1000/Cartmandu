package com.cartmandu.shop.ui.parts

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts.PickMultipleVisualMedia
import androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia
import androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia.ImageOnly
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.dp
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.viewmodel.compose.SavedStateHandleSaveableApi
import androidx.lifecycle.viewmodel.compose.saveable
import coil3.compose.AsyncImage
import com.cartmandu.shop.data.Media
import com.cartmandu.shop.texts.photoProblem
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop
import java.io.IOException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json

private val SIDE_OF_PHOTO = 104.dp
private val REMOVE = 28.dp
private const val ON_ITS_WAY = 0.45f

/** A photo that goes along with something. [picture]: where it is, to show it. [copy]: the one that
 *  the shop has; null while the photo is still on its way there. */
class TrayPhoto(val picture: String, copy: Media? = null) {
    constructor(copy: Media) : this(copy.thumb, copy)

    var copy by mutableStateOf(copy)
}

/** Only the shop's copies stay when Android closes the app: the phone's own photos are lent until then. */
private val COPIES = Saver<List<TrayPhoto>?, String>(
    { photos -> Json.encodeToString(photos?.mapNotNull { it.copy }) },
    { kept -> Json.decodeFromString<List<Media>?>(kept)?.map(::TrayPhoto) },
)

/** The photos that a buyer sends along, at most [most]. They are on their way as soon as they are
 *  picked, one after the other, so that nobody waits for them at the end. */
@OptIn(SavedStateHandleSaveableApi::class)
@Stable
class PhotoTray(
    private val scope: CoroutineScope,
    kept: SavedStateHandle,
    val most: Int,
    private val send: suspend (Uri) -> Media,
) {
    private var known by mutableStateOf(emptyList<TrayPhoto>())

    /** What the buyer has made of the [known] ones; null as long as nothing has changed. */
    private var changed by kept.saveable(stateSaver = COPIES) { mutableStateOf<List<TrayPhoto>?>(null) }
    val photos: List<TrayPhoto> get() = changed ?: known

    /** The key of the text for what went wrong last. */
    var problem by mutableStateOf<String?>(null)
        private set

    /** Which of those that were picked together is on its way, and how many they are. */
    var sending by mutableStateOf<Pair<Int, Int>?>(null)
        private set
    private var work: Job? = null

    val ids: List<String> get() = photos.mapNotNull { it.copy?.id }

    /** Older phones let the buyer pick more than there is room for. */
    fun add(picked: List<Uri>) {
        if (picked.isEmpty()) return
        val fit = picked.take(most - photos.size)
        val new = fit.map { TrayPhoto(it.toString()) }
        problem = if (fit.size < picked.size) "media.errors.max" else null
        changed = photos + new
        work = scope.launch {
            new.forEachIndexed { i, photo ->
                if (photo !in photos) return@forEachIndexed // taken out before it was its turn
                sending = i + 1 to new.size
                try {
                    photo.copy = send(fit[i])
                } catch (e: IOException) {
                    changed = photos - photo
                    problem = photoProblem(e)
                }
            }
            sending = null
        }
    }

    /** Photos that went along before. */
    fun show(known: List<TrayPhoto>) {
        this.known = known
    }

    fun takeOut(photo: TrayPhoto) {
        changed = photos - photo
        problem = null
    }

    fun clear() {
        work?.cancel()
        sending = null
        problem = null
        changed = null
    }
}

/** Picks photos with Android's own window, which shows the app only what the buyer taps, and takes
 *  them out again. [note]: what they are for, or who sees them. */
@Composable
fun PhotoPicker(tray: PhotoTray, label: String, note: String? = null) {
    val t = LocalTexts.current
    val one = rememberLauncherForActivityResult(PickVisualMedia()) { tray.add(listOfNotNull(it)) }
    // Android's window for several wants to know how many, and that must be more than one.
    val several = rememberLauncherForActivityResult(PickMultipleVisualMedia(tray.most.coerceAtLeast(2))) { tray.add(it) }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(label, style = Shop.type.label)
        val hint = listOfNotNull(note, t("media.hint", "count" to tray.most)).joinToString(" ")
        Text(hint, style = Shop.type.lead, color = Colours.inkSoft)
        if (tray.photos.isNotEmpty()) {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                tray.photos.forEachIndexed { i, photo -> Picked(photo, i + 1) { tray.takeOut(photo) } }
            }
        }
        tray.problem?.let { Note(t(it, "count" to tray.most), Tone.BAD) }
        if (tray.photos.size < tray.most || tray.sending != null) {
            val sending = tray.sending
            val words = when {
                sending == null -> t("media.add")
                sending.second == 1 -> t("media.uploading")
                else -> t("media.uploadingOf", "at" to sending.first, "of" to sending.second)
            }
            val pick = { (if (tray.most - tray.photos.size > 1) several else one).launch(PickVisualMediaRequest(ImageOnly)) }
            QuietButton(words, pick, Modifier.fillMaxWidth(), enabled = sending == null)
        }
    }
}

@Composable
private fun Picked(photo: TrayPhoto, number: Int, onRemove: () -> Unit) {
    val t = LocalTexts.current
    Box(Modifier.size(SIDE_OF_PHOTO)) {
        AsyncImage(
            photo.picture,
            contentDescription = t("media.photoAlt", "number" to number),
            contentScale = ContentScale.Crop,
            modifier = Modifier.fillMaxSize().clip(Corners.small).background(Colours.creamShade)
                .border(1.dp, Colours.rule, Corners.small).alpha(if (photo.copy == null) ON_ITS_WAY else 1f),
        )
        RoundIcon(
            Icons.cross,
            t("media.remove", "number" to number),
            onRemove,
            // Large enough for a finger, and the photo can still be seen.
            Modifier.align(Alignment.TopEnd).drawBehind { drawCircle(Colours.white, REMOVE.toPx() / 2, alpha = 0.92f) },
        )
    }
}
