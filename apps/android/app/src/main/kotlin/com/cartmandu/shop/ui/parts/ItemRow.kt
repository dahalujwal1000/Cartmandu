package com.cartmandu.shop.ui.parts

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.data.Glimpse
import com.cartmandu.shop.rules.optionText
import com.cartmandu.shop.ui.opens
import com.cartmandu.shop.ui.rememberOpening
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop
import kotlinx.serialization.json.JsonPrimitive

/** A small photo, the name, and what there is to say about it. Photo and name open the product. */
@Composable
fun ItemRow(
    product: Glimpse,
    onOpen: (() -> Unit)?,
    modifier: Modifier = Modifier,
    name: String = LocalTexts.current.productName(product.nameEn, product.nameNe),
    before: @Composable RowScope.() -> Unit = {},
    about: @Composable ColumnScope.() -> Unit,
) {
    val opening = rememberOpening()
    val shop = LocalShop.current
    val tap = if (onOpen == null) {
        Modifier
    } else {
        Modifier.clickable {
            shop.glimpse = product
            opening(onOpen)
        }
    }
    Row(if (onOpen == null) modifier else modifier.opens(opening), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        before()
        // The name beside it opens the same page: a screen reader needs only one of them.
        Photo(product.image, Modifier.size(72.dp).clip(Corners.small).clearAndSetSemantics {}.then(tap))
        Column(Modifier.weight(1f), Arrangement.spacedBy(2.dp)) {
            Text(
                name,
                style = Shop.type.bodyBold,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = tap,
            )
            about()
        }
    }
}

/** "Size: EU 41", or nothing. */
@Composable
fun OptionWords(attributes: Map<String, JsonPrimitive>) {
    val words = optionText(attributes, LocalTexts.current)
    if (words.isNotEmpty()) Text(words, style = Shop.type.label)
}
