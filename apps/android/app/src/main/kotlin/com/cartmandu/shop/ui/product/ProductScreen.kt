package com.cartmandu.shop.ui.product

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.data.Load
import com.cartmandu.shop.data.ProductDetail
import com.cartmandu.shop.data.Refused
import com.cartmandu.shop.data.value
import com.cartmandu.shop.rules.dependsOnChoice
import com.cartmandu.shop.rules.discountPercent
import com.cartmandu.shop.rules.formatNpr
import com.cartmandu.shop.rules.hasChoice
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.home.reason
import com.cartmandu.shop.ui.openWebsite
import com.cartmandu.shop.ui.parts.EmptyState
import com.cartmandu.shop.ui.parts.FailedState
import com.cartmandu.shop.ui.parts.MainButton
import com.cartmandu.shop.ui.parts.ProductCard
import com.cartmandu.shop.ui.parts.QuietButton
import com.cartmandu.shop.ui.parts.Rating
import com.cartmandu.shop.ui.parts.RoundIcon
import com.cartmandu.shop.ui.parts.SIDE
import com.cartmandu.shop.ui.parts.SearchBar
import com.cartmandu.shop.ui.parts.SwipeRow
import com.cartmandu.shop.ui.parts.WaitingBox
import com.cartmandu.shop.ui.parts.WaitingNote
import com.cartmandu.shop.ui.shareLink
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

private const val GONE = 404

@Composable
fun ProductScreen(model: ProductModel, go: Go, onBack: () -> Unit) {
    val product = model.product.state.value
    Column(Modifier.fillMaxSize()) {
        SearchBar(onSearch = { go(Route.Search()) }, onBack = onBack, end = { ShareButton(product) })
        when (val state = model.product.state) {
            Load.Waiting -> Waiting()
            is Load.Failed -> Failed(state, model::retry, go)
            is Load.Ready -> ProductPage(model, state.value, go, Modifier.weight(1f))
        }
    }
}

@Composable
private fun ProductPage(model: ProductModel, product: ProductDetail, go: Go, modifier: Modifier) {
    val t = LocalTexts.current
    var viewing by rememberSaveable { mutableStateOf<Int?>(null) }
    val picked = model.offers(product)
    LazyColumn(modifier, rememberLazyListState(), contentPadding = PaddingValues(bottom = 24.dp)) {
        item(key = "photos") { Gallery(product.images, onOpen = { viewing = it }) }
        part("price") { PriceBlock(model, product) }
        part("name") { Names(product, low = isLow(model, product)) }
        if (hasChoice(product.variants)) part("options") { Options(model, product) }
        part("offer") { BestOffer(model, picked, go) }
        section("about") { About(product, model.chosen(product)) }
        if (picked.offers.isNotEmpty()) section("sellers") { Sellers(model, picked) }
        if (product.priceHistory.isNotEmpty()) section("prices") { PriceHistory(product.priceHistory) }
        section("reviews") { Reviews(model) }
        val similar = model.similar.state.value.orEmpty()
        if (similar.isNotEmpty()) {
            section("similar") {
                SwipeRow(t("recommend.alsoLike"), similar, key = { it.product.id }) { item, width ->
                    val open = { go(Route.Product(item.product.slug)) }
                    ProductCard(item.product, open, width, note = reason(item, t, here = product.slug))
                }
            }
        }
        part("category") {
            val category = product.category
            val name = t.categoryName(category.nameEn, category.nameNe)
            QuietButton(
                t("categoryPage.everything", "name" to name),
                { go(Route.Products(category = category.slug)) },
                Modifier.fillMaxWidth(),
            )
        }
    }
    BuyBar(product, model)
    viewing?.let { PhotoViewer(product.images, start = it, onClose = { viewing = null }) }
}

/** Two things of the page that belong together, close under each other. */
private fun LazyListScope.part(key: String, content: @Composable () -> Unit) {
    item(key = key) { Column(Modifier.padding(start = SIDE, end = SIDE, top = 14.dp)) { content() } }
}

/** A part with a heading of its own, after a line. */
private fun LazyListScope.section(key: String, content: @Composable () -> Unit) {
    item(key = key) {
        Column(Modifier.padding(start = SIDE, end = SIDE, top = 24.dp), Arrangement.spacedBy(12.dp)) {
            HorizontalDivider(color = Colours.rule)
            content()
        }
    }
}

private fun isLow(model: ProductModel, product: ProductDetail): Boolean =
    product.lowestIn30Days && model.offers(product).best?.let(model::price) == product.bestPricePaisa

@Composable
private fun PriceBlock(model: ProductModel, product: ProductDetail) {
    val t = LocalTexts.current
    val best = model.offers(product).best
    if (best == null) {
        Text(t("catalog.unavailable"), style = Shop.type.title)
        return
    }
    val total = model.price(best)
    val estimate = model.estimates[best.id]
    val off = discountPercent(total, product.mrpPaisa)
    FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp), itemVerticalAlignment = Alignment.CenterVertically) {
        if (model.chosen(product) == null && dependsOnChoice(product.variants, model::price)) {
            Text(t("options.from"), style = Shop.type.body, color = Colours.inkSoft)
        }
        Text(formatNpr(total, t.language), style = Shop.type.bigPrice)
        if (off != null && product.mrpPaisa != null) {
            Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                Text(t("catalog.mrp"), style = Shop.type.lead, color = Colours.inkSoft)
                Text(
                    formatNpr(product.mrpPaisa, t.language),
                    style = Shop.type.lead,
                    color = Colours.inkSoft,
                    textDecoration = TextDecoration.LineThrough,
                )
            }
            Text(t("catalog.percentOff", "percent" to off), style = Shop.type.label, color = Colours.madder)
        }
    }
    Text(
        t(
            if (estimate == null) "catalog.estimateBreakdown" else "catalog.deliveryBreakdown",
            "item" to formatNpr(best.salePricePaisa ?: best.pricePaisa, t.language),
            "fee" to formatNpr(estimate?.feePaisa ?: best.deliveryFeePaisa, t.language),
        ),
        style = Shop.type.lead,
        color = Colours.inkSoft,
    )
}

@Composable
private fun Names(product: ProductDetail, low: Boolean) {
    val t = LocalTexts.current
    val name = t.productName(product.nameEn, product.nameNe)
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        product.brand?.let { Text(it, style = Shop.type.lead, color = Colours.inkFaint) }
        Text(name, style = Shop.type.title, modifier = Modifier.semantics { heading() })
        // The model, for buyers who compare with other shops.
        if (product.nameEn !in name) Text(product.nameEn, style = Shop.type.lead, color = Colours.inkFaint)
        Rating(product.ratingAverage, product.ratingCount)
        if (!product.isLocalProduct && !low) return@Column
        FlowRow(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            if (product.isLocalProduct) Text(t("catalog.madeInNepal"), style = Shop.type.label)
            if (low) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.arrowDown, contentDescription = null, tint = Colours.juniper, modifier = Modifier.size(16.dp))
                    Text(t("catalog.lowestIn30Days"), style = Shop.type.label, color = Colours.juniper)
                }
            }
        }
    }
}

/** Always within reach of the thumb. */
@Composable
private fun BuyBar(product: ProductDetail, model: ProductModel) {
    val t = LocalTexts.current
    val context = LocalContext.current
    val shop = LocalShop.current
    Surface(color = Colours.white, shadowElevation = 8.dp) {
        MainButton(
            t("app.firstLook.buy"),
            {
                val variant = model.chosen(product)?.id?.let { "?variant=$it" }.orEmpty()
                openWebsite(context, shop.api.address("/products/${product.slug}$variant"))
            },
            Modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = SIDE, vertical = 10.dp),
            enabled = model.offers(product).best != null,
        )
    }
}

@Composable
private fun ShareButton(product: ProductDetail?) {
    val t = LocalTexts.current
    val context = LocalContext.current
    val shop = LocalShop.current
    val name = product?.let { t.productName(it.nameEn, it.nameNe) }.orEmpty()
    RoundIcon(
        Icons.share,
        t("share.label", "name" to name),
        { product?.let { shareLink(context, name, shop.api.address("/products/${it.slug}")) } },
        tint = Colours.white,
    )
}

@Composable
private fun Failed(state: Load.Failed, onRetry: () -> Unit, go: Go) {
    val t = LocalTexts.current
    if ((state.error as? Refused)?.status != GONE) {
        FailedState(state.error, onRetry)
        return
    }
    EmptyState(Icons.box, t("catalog.productNotFound")) {
        MainButton(t("catalog.backToProducts"), { go(Route.Products()) })
    }
}

@Composable
private fun Waiting() {
    Column {
        WaitingBox(Modifier.fillMaxWidth().height(gallerySide()))
        Column(Modifier.background(Colours.cream).padding(SIDE), Arrangement.spacedBy(12.dp)) {
            WaitingBox(Modifier.size(width = 170.dp, height = 34.dp))
            WaitingBox(Modifier.size(width = 230.dp, height = 18.dp))
            WaitingBox(Modifier.fillMaxWidth().height(28.dp))
            WaitingNote()
        }
    }
}
