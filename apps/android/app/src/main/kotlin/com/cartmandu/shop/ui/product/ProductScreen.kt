package com.cartmandu.shop.ui.product

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.data.DeliveryTerms
import com.cartmandu.shop.data.Glimpse
import com.cartmandu.shop.data.Load
import com.cartmandu.shop.data.Offer
import com.cartmandu.shop.data.ProductDetail
import com.cartmandu.shop.data.ProductImage
import com.cartmandu.shop.data.Refused
import com.cartmandu.shop.data.value
import com.cartmandu.shop.rules.dependsOnChoice
import com.cartmandu.shop.rules.discountPercent
import com.cartmandu.shop.rules.formatNpr
import com.cartmandu.shop.rules.hasChoice
import com.cartmandu.shop.texts.Texts
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.Screen
import com.cartmandu.shop.ui.hasArrived
import com.cartmandu.shop.ui.home.reason
import com.cartmandu.shop.ui.parts.CartButton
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
import com.cartmandu.shop.ui.parts.WaitingLine
import com.cartmandu.shop.ui.parts.WaitingNote
import com.cartmandu.shop.ui.parts.WhenBackOnline
import com.cartmandu.shop.ui.parts.arriving
import com.cartmandu.shop.ui.parts.outOfDateSoon
import com.cartmandu.shop.ui.parts.rememberArrival
import com.cartmandu.shop.ui.parts.rememberListPlace
import com.cartmandu.shop.ui.questions.Questions
import com.cartmandu.shop.ui.reviews.Reviews
import com.cartmandu.shop.ui.shareLink
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop
import com.cartmandu.shop.ui.wishlist.SaveOnPhoto
import kotlinx.coroutines.launch

/** Photos, price and name come before the sizes. */
private const val OPTIONS_AT = 3

@Composable
fun ProductScreen(model: ProductModel, go: Go, onBack: () -> Unit) {
    val state = model.product.state
    val product = state.value.takeIf { hasArrived() }
    Screen({
        SearchBar(onSearch = { go(Route.Search()) }, onBack = onBack, end = {
            ShareButton(product)
            CartButton()
        })
    }) {
        if (state is Load.Failed) Failed(state, model::retry, go) else ProductPage(model, product, go, Modifier.weight(1f))
    }
}

/** Without a [product] it is still on its way: the page shows what is known, and boxes for the rest. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ProductPage(model: ProductModel, product: ProductDetail?, go: Go, modifier: Modifier) {
    val images = product?.images ?: model.glimpse?.let { listOfNotNull(it.image) }
    val photos = rememberPhotos(images.orEmpty().size)
    val list = rememberListPlace(product != null && model.settled)
    val arrival = rememberArrival(product == null)
    val scope = rememberCoroutineScope()
    val toOptions: () -> Unit = { scope.launch { list.animateScrollToItem(OPTIONS_AT) } }
    val best = product?.let { model.offers(it).best }
    // The price from the card, and then the one from the product: both hold near the seller only.
    val known = if (best == null) product != null || model.delivery.district == null else model.delivery.known(best.id)
    val sure = Modifier.outOfDateSoon(!known)
    PullToRefreshBox(model.product.refreshing, model::refresh, modifier) {
        LazyColumn(Modifier.fillMaxSize(), list, contentPadding = PaddingValues(bottom = 24.dp)) {
            item(key = "photos") {
                if (images == null) {
                    WaitingBox(Modifier.fillMaxWidth().height(gallerySide()))
                } else {
                    Gallery(images, photos) { corner -> Save(product, model.glimpse, corner) }
                }
            }
            if (product == null) {
                onItsWay(model.glimpse, sure)
            } else {
                everything(model, product, go, sure, Modifier.arriving(arrival), toOptions)
            }
        }
    }
    LaunchedEffect(best?.id) { model.goesWell.look(best) }
    WhenBackOnline(model::lookAgain)
    BuyBar(product, model, go, onChoiceMissing = toOptions)
    if (images != null) photos.viewing?.let { LargePhoto(images, start = it, photos) }
}

@Composable
private fun LargePhoto(images: List<ProductImage>, start: Int, photos: Photos) {
    val scope = rememberCoroutineScope()
    PhotoViewer(images, start, photos.place, onAway = { photos.away = it }) { last ->
        photos.viewing = null
        // The page goes on with the photo that was looked at last.
        scope.launch { photos.pager.scrollToPage(last) }
    }
}

@Composable
private fun Save(product: ProductDetail?, glimpse: Glimpse?, modifier: Modifier) {
    val t = LocalTexts.current
    if (product != null) {
        SaveOnPhoto(product.slug, t.productName(product.nameEn, product.nameNe), modifier)
    } else if (glimpse != null) {
        SaveOnPhoto(glimpse.slug, t.productName(glimpse.nameEn, glimpse.nameNe), modifier)
    }
}

/** [new] fades in what was not there yet; price and name stood on the card already. [sure] is for the price. */
private fun LazyListScope.everything(
    model: ProductModel,
    product: ProductDetail,
    go: Go,
    sure: Modifier,
    new: Modifier,
    onChoiceMissing: () -> Unit,
) {
    val picked = model.offers(product)
    val known = if (model.glimpse == null) new else Modifier
    part("price") { PriceBlock(model, product, known.then(sure), new) }
    part("name") { Names(product, low = isLow(model, product), known, new) }
    if (hasChoice(product.variants)) part("options", new) { Options(model, product) }
    part("offer", new) { BestOffer(model, product, picked, go) }
    section("about", new) { About(product, model.chosen(product)) }
    val best = picked.best
    if (best != null && model.goesWell.others.isNotEmpty()) {
        section("together") { Together(model, product, best, go, onChoiceMissing) }
    }
    if (picked.offers.isNotEmpty()) section("sellers", new) { Sellers(model, picked) }
    if (product.priceHistory.isNotEmpty()) section("prices", new) { PriceHistory(product.priceHistory) }
    section("reviews", new) { Reviews(model.reviews, product, go) }
    section("questions", new) { Questions(model.questions, product, go) }
    val similar = model.similar.state.value.orEmpty()
    if (similar.isNotEmpty()) {
        section("similar") {
            val t = LocalTexts.current
            SwipeRow(t("recommend.alsoLike"), similar, key = { it.product.id }) { item, width ->
                ProductCard(item.product, width, note = reason(item, t, here = product.slug))
            }
        }
    }
    part("category") {
        val t = LocalTexts.current
        val category = product.category
        val name = t.categoryName(category.nameEn, category.nameNe)
        QuietButton(
            t("categoryPage.everything", "name" to name),
            { go(Route.Products(category = category.slug)) },
            Modifier.fillMaxWidth(),
        )
    }
}

/** In the places where [everything] puts them, so that nothing moves when the rest is here. */
private fun LazyListScope.onItsWay(glimpse: Glimpse?, sure: Modifier) {
    part("price") {
        val price = glimpse?.pricePaisa
        if (price == null) WaitingLine(Shop.type.bigPrice, 170.dp) else PriceLine(price, glimpse.mrpPaisa, sure)
        WaitingLine(Shop.type.lead, 230.dp)
    }
    part("name") {
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            WaitingLine(Shop.type.lead, 90.dp)
            if (glimpse == null) {
                WaitingLine(Shop.type.title, 280.dp)
            } else {
                Name(LocalTexts.current.productName(glimpse.nameEn, glimpse.nameNe))
            }
        }
    }
    part("offer") {
        WaitingBox(Modifier.fillMaxWidth().height(180.dp), Corners.card)
        WaitingNote()
    }
}

/** Two things of the page that belong together, close under each other. */
private fun LazyListScope.part(key: String, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    item(key = key) { Column(modifier.padding(start = SIDE, end = SIDE, top = 14.dp)) { content() } }
}

/** A part with a heading of its own, after a line. */
private fun LazyListScope.section(key: String, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    item(key = key) {
        Column(modifier.padding(start = SIDE, end = SIDE, top = 24.dp), Arrangement.spacedBy(12.dp)) {
            HorizontalDivider(color = Colours.rule)
            content()
        }
    }
}

private fun isLow(model: ProductModel, product: ProductDetail): Boolean =
    product.lowestIn30Days && model.offers(product).best?.let(model::price) == product.bestPricePaisa

@Composable
private fun PriceBlock(model: ProductModel, product: ProductDetail, modifier: Modifier, new: Modifier) {
    val t = LocalTexts.current
    val best = model.offers(product).best
    val from = model.chosen(product) == null && dependsOnChoice(product.variants, model::price)
    PriceLine(best?.let(model::price), product.mrpPaisa, modifier, from)
    if (best == null) return
    Text(whatIsInIt(best, model.delivery, t), new, style = Shop.type.lead, color = Colours.inkSoft)
}

/** Stands under the price. A seller's own fee holds in their area only: further away it costs more. */
private fun whatIsInIt(offer: Offer, delivery: DeliveryTerms, t: Texts): String {
    val item = formatNpr(offer.salePricePaisa ?: offer.pricePaisa, t.language)
    if (!delivery.known(offer.id)) return t("catalog.plusDelivery", "item" to item, "district" to delivery.district.orEmpty())
    val estimate = delivery[offer.id]
    val fee = estimate?.feePaisa ?: offer.deliveryFeePaisa
    if (fee == 0L) return t(if (estimate == null) "app.freeDeliveryNear" else "app.freeDelivery")
    val words = if (estimate == null) "catalog.estimateBreakdown" else "catalog.deliveryBreakdown"
    return t(words, "item" to item, "fee" to formatNpr(fee, t.language))
}

/** The price at the door. With [from] another size can cost more. */
@Composable
private fun PriceLine(total: Long?, mrp: Long?, modifier: Modifier = Modifier, from: Boolean = false) {
    val t = LocalTexts.current
    if (total == null) {
        Text(t("catalog.unavailable"), style = Shop.type.title)
        return
    }
    val off = discountPercent(total, mrp)
    FlowRow(modifier, Arrangement.spacedBy(10.dp), itemVerticalAlignment = Alignment.CenterVertically) {
        if (from) Text(t("options.from"), style = Shop.type.body, color = Colours.inkSoft)
        Text(formatNpr(total, t.language), style = Shop.type.bigPrice)
        if (off == null || mrp == null) return@FlowRow
        Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
            Text(t("catalog.mrp"), style = Shop.type.lead, color = Colours.inkSoft)
            Text(
                formatNpr(mrp, t.language),
                style = Shop.type.lead,
                color = Colours.inkSoft,
                textDecoration = TextDecoration.LineThrough,
            )
        }
        Text(t("catalog.percentOff", "percent" to off), style = Shop.type.label, color = Colours.madder)
    }
}

@Composable
private fun Name(name: String, modifier: Modifier = Modifier) =
    Text(name, modifier.semantics { heading() }, style = Shop.type.title)

@Composable
private fun Names(product: ProductDetail, low: Boolean, modifier: Modifier, new: Modifier) {
    val t = LocalTexts.current
    val name = t.productName(product.nameEn, product.nameNe)
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        product.brand?.let { Text(it, new, style = Shop.type.lead, color = Colours.inkFaint) }
        Name(name, modifier)
        // The model, for buyers who compare with other shops.
        if (product.nameEn !in name) Text(product.nameEn, new, style = Shop.type.lead, color = Colours.inkFaint)
        Rating(product.ratingAverage, product.ratingCount, new)
        if (!product.isLocalProduct && !low) return@Column
        FlowRow(new, Arrangement.spacedBy(14.dp)) {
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
    if ((state.error as? Refused)?.gone != true) {
        FailedState(state.error, onRetry)
        return
    }
    EmptyState(Icons.box, t("catalog.productNotFound")) {
        MainButton(t("catalog.backToProducts"), { go(Route.Products()) })
    }
}
