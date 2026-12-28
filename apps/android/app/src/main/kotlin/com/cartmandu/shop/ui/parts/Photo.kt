package com.cartmandu.shop.ui.parts

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import coil3.request.CachePolicy
import coil3.request.ImageRequest
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.data.ProductImage
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts

/** Photos of the thing itself on white (Amazon Berkeley Objects). They sit whole on a white tile. */
private const val PACKSHOT = "abo"
private const val PROOF = "/media/evidence/"

/**
 * A product's photo, decoded at the size it is shown. [full] takes the large file, for the product
 * page; lists take the small one. [name]: what a screen reader says, nothing where the name of the
 * product stands beside it.
 */
@Composable
fun Photo(image: ProductImage?, modifier: Modifier = Modifier, full: Boolean = false, name: String? = null) {
    val packshot = image?.source == PACKSHOT
    var large by remember(image, full) { mutableStateOf(full) }
    var failed by remember(image, full) { mutableStateOf(false) }
    Box(modifier.clipToBounds().background(if (packshot) Colours.white else Colours.creamShade)) {
        if (image == null || failed) {
            NoPhoto()
        } else {
            AsyncImage(
                model = if (large) large(image) else small(image),
                contentDescription = name,
                // Without internet the small one may still be there.
                onError = { if (large) large = false else failed = true },
                contentScale = if (packshot) ContentScale.Fit else ContentScale.Crop,
                modifier = Modifier.fillMaxSize().padding(if (packshot) 8.dp else 0.dp),
            )
        }
    }
}

/** Proof about an order is for the buyer and the shop, and doesn't stay on the phone's disk. Its address
 *  is only good for an hour anyway. */
fun ImageRequest.Builder.discreet(address: String): ImageRequest.Builder =
    if (PROOF in address) diskCachePolicy(CachePolicy.DISABLED) else this

@Composable
private fun small(image: ProductImage): ImageRequest {
    val address = LocalShop.current.api.address(image.thumb)
    val context = LocalContext.current
    return remember(address) { ImageRequest.Builder(context).data(address).discreet(address).build() }
}

/** The small photo of a card is still in the memory, and stands in until the large one is here. */
@Composable
private fun large(image: ProductImage): ImageRequest {
    val shop = LocalShop.current
    val context = LocalContext.current
    return remember(image) {
        ImageRequest.Builder(context).data(shop.api.address(image.url)).discreet(image.url)
            .placeholderMemoryCacheKey(shop.api.address(image.thumb)).build()
    }
}

@Composable
private fun NoPhoto() {
    val words = LocalTexts.current("catalog.noImage")
    Box(
        Modifier.fillMaxSize().clearAndSetSemantics { contentDescription = words },
        contentAlignment = Alignment.Center,
    ) {
        Icon(Icons.photo, contentDescription = null, tint = Colours.inkFaint, modifier = Modifier.size(36.dp))
    }
}
