package com.cartmandu.shop.ui.home

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.data.Category
import com.cartmandu.shop.data.Load
import com.cartmandu.shop.data.ShopForTile
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.opens
import com.cartmandu.shop.ui.parts.Photo
import com.cartmandu.shop.ui.parts.WaitingBox
import com.cartmandu.shop.ui.parts.fitting
import com.cartmandu.shop.ui.parts.gives
import com.cartmandu.shop.ui.parts.rememberTouch
import com.cartmandu.shop.ui.rememberOpening
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

private const val PHOTO_SHAPE = 4f / 3
private val WORD_SIDE = 6.dp
private val BETWEEN = 8.dp

/** Women, men and children, side by side. A category that an admin hides has no tile, and
 * the others keep their size. */
@Composable
fun ShopForTiles(categories: Load<List<Category>>, go: Go) {
    val t = LocalTexts.current
    val all = LocalShop.current.shopFor.tiles
    if (categories is Load.Waiting) {
        Row(horizontalArrangement = Arrangement.spacedBy(BETWEEN)) {
            for (tile in all) WaitingBox(Modifier.weight(1f).aspectRatio(1f), Corners.card)
        }
        return
    }
    val shown = (categories as? Load.Ready)?.value.orEmpty()
    val tiles = all.mapNotNull { tile -> shown.firstOrNull { it.slug == tile.slug }?.let { tile to it } }
    if (tiles.isEmpty()) return
    BoxWithConstraints {
        val width = (maxWidth - BETWEEN * (all.size - 1)) / all.size
        val style = Shop.type.bodyBold.fitting(tiles.map { t(it.first.name) }, width - WORD_SIDE * 2)
        Row(horizontalArrangement = Arrangement.spacedBy(BETWEEN)) {
            for ((tile, category) in tiles) {
                PhotoTile(tile, "${t(tile.name)} · ${t.categoryName(category.nameEn, category.nameNe)}", style, Modifier.width(width)) {
                    go(Route.Products(category = tile.slug))
                }
            }
        }
    }
}

@Composable
private fun PhotoTile(tile: ShopForTile, spoken: String, style: TextStyle, modifier: Modifier, onClick: () -> Unit) {
    val touch = rememberTouch()
    val opening = rememberOpening()
    Surface(
        onClick = { opening(onClick) },
        modifier = modifier.opens(opening).gives(touch).semantics { contentDescription = spoken },
        shape = Corners.card,
        color = Colours.white,
        border = BorderStroke(1.dp, Colours.rule),
        interactionSource = touch,
    ) {
        Column {
            Photo(tile.image, Modifier.fillMaxWidth().aspectRatio(PHOTO_SHAPE).clearAndSetSemantics {})
            Text(
                LocalTexts.current(tile.name),
                Modifier.fillMaxWidth().heightIn(min = 40.dp).wrapContentHeight().padding(WORD_SIDE),
                style = style,
                color = Colours.navyDeep,
                textAlign = TextAlign.Center,
            )
        }
    }
}
