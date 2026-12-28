package com.cartmandu.shop.ui.home

import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.data.Glimpse
import com.cartmandu.shop.ui.LocalGo
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.opens
import com.cartmandu.shop.ui.parts.Photo
import com.cartmandu.shop.ui.parts.SwipeRow
import com.cartmandu.shop.ui.parts.gives
import com.cartmandu.shop.ui.parts.rememberTouch
import com.cartmandu.shop.ui.rememberOpening
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

private val TILE = 104.dp

/** What this phone looked at last. No prices: they may have changed since then. */
@Composable
fun RecentRow(products: List<Glimpse>) =
    SwipeRow(LocalTexts.current("shopUI.recent"), products, { it.slug }, width = TILE) { product, width ->
        RecentTile(product, width)
    }

@Composable
private fun RecentTile(product: Glimpse, modifier: Modifier) {
    val shop = LocalShop.current
    val go = LocalGo.current
    val touch = rememberTouch()
    val opening = rememberOpening()
    val open = {
        shop.glimpse = product
        opening { go(Route.Product(product.slug)) }
    }
    Column(modifier.opens(opening).gives(touch).clip(Corners.card).clickable(touch, LocalIndication.current, onClick = open)) {
        Photo(
            product.image,
            Modifier.fillMaxWidth().aspectRatio(1f)
                .clip(Corners.card).border(1.dp, Colours.rule, Corners.card),
        )
        Text(
            LocalTexts.current.productName(product.nameEn, product.nameNe),
            Modifier.padding(horizontal = 2.dp, vertical = 6.dp),
            style = Shop.type.small,
            minLines = 2,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
    }
}
