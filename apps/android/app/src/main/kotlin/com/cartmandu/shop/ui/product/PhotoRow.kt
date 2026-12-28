package com.cartmandu.shop.ui.product

import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.toSize
import com.cartmandu.shop.data.ProductImage
import com.cartmandu.shop.ui.parts.Photo
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.LocalTexts

private val SIDE_OF_PHOTO = 88.dp

/** Small photos that somebody has sent. A tap opens them on the whole screen, out of their place. */
@Composable
fun PhotoRow(photos: List<ProductImage>, modifier: Modifier = Modifier) {
    if (photos.isEmpty()) return
    val t = LocalTexts.current
    var open by rememberSaveable { mutableStateOf<Int?>(null) }
    var away by remember { mutableStateOf(false) }
    val places = remember { mutableMapOf<Int, Rect>() }
    FlowRow(modifier, Arrangement.spacedBy(8.dp), Arrangement.spacedBy(8.dp)) {
        photos.forEachIndexed { i, photo ->
            val enlarge = t("photos.enlarge", "n" to i + 1, "total" to photos.size)
            Photo(
                photo,
                Modifier.size(SIDE_OF_PHOTO)
                    .onGloballyPositioned { places[i] = Rect(it.localToWindow(Offset.Zero), it.size.toSize()) }
                    .alpha(if (away && open == i) 0f else 1f)
                    .clip(Corners.small).border(1.dp, Colours.rule, Corners.small)
                    .clickable(onClickLabel = enlarge) { open = i }
                    // Here and not on the picture, which may be missing.
                    .semantics { contentDescription = photo.alt },
            )
        }
    }
    val start = open ?: return
    PhotoViewer(photos, start, places[start] ?: Rect.Zero, onAway = { away = it }) { open = null }
}
