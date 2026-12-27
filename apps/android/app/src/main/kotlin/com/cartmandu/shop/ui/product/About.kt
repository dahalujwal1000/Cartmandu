package com.cartmandu.shop.ui.product

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.data.ProductDetail
import com.cartmandu.shop.data.ProductImage
import com.cartmandu.shop.data.Variant
import com.cartmandu.shop.rules.optionName
import com.cartmandu.shop.ui.openWebsite
import com.cartmandu.shop.ui.parts.SectionTitle
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

private const val FACT_NAME_SHARE = 0.35f

/** Colour, material and number, then the points of the description (one per line), then who took the
 *  photos: many of their licences ask for the name. */
@Composable
fun About(product: ProductDetail, variant: Variant?) {
    val t = LocalTexts.current
    val facts = buildList {
        product.colour?.let { add(t("catalog.colour") to it) }
        product.material?.let { add(t("catalog.material") to it) }
        variant?.attributes?.forEach { (key, value) -> add(optionName(key, t) to value.content) }
        variant?.let { add(t("catalog.sku") to it.sku) }
    }
    SectionTitle(t("catalog.aboutItem"))
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        for ((name, value) in facts) {
            Row {
                Text(name, Modifier.weight(FACT_NAME_SHARE), style = Shop.type.lead, color = Colours.inkFaint)
                Text(value, Modifier.weight(1 - FACT_NAME_SHARE), style = Shop.type.lead)
            }
        }
    }
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        for (line in product.description.orEmpty().lines().filter(String::isNotBlank)) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("•", style = Shop.type.lead, color = Colours.inkFaint)
                Text(line.trim(), style = Shop.type.lead)
            }
        }
    }
    for (image in product.images.filter { it.creditName != null }.distinctBy { it.source to it.creditName }) {
        Credit(image)
    }
}

@Composable
private fun Credit(image: ProductImage) {
    val t = LocalTexts.current
    val context = LocalContext.current
    val source = when (image.source) {
        "abo" -> " · Amazon Berkeley Objects (CC BY 4.0)"
        "unsplash" -> " ${t("catalog.onUnsplash")} Unsplash"
        else -> ""
    }
    val address = image.creditUrl
    Text(
        "${t("catalog.photoBy")} ${image.creditName}$source",
        style = Shop.type.small,
        color = Colours.inkFaint,
        textDecoration = if (address == null) null else TextDecoration.Underline,
        modifier = if (address == null) {
            Modifier
        } else {
            Modifier.clickable { openWebsite(context, address) }.heightIn(min = 40.dp).wrapContentHeight()
        },
    )
}
