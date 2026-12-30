package com.cartmandu.shop.ui.parts

import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.data.DealItem
import com.cartmandu.shop.data.Glimpse
import com.cartmandu.shop.data.ProductSummary
import com.cartmandu.shop.data.SaleItem
import com.cartmandu.shop.rules.discountPercent
import com.cartmandu.shop.rules.formatNpr
import com.cartmandu.shop.rules.formatNumber
import com.cartmandu.shop.rules.formatRating
import com.cartmandu.shop.texts.Texts
import com.cartmandu.shop.texts.cashWords
import com.cartmandu.shop.ui.LocalGo
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.opens
import com.cartmandu.shop.ui.rememberOpening
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop
import com.cartmandu.shop.ui.wishlist.SaveOnPhoto

/** From this percentage on a saving is worth the red label; less is said in plain words. */
private const val RED_LABEL_FROM = 10

/** How much of a card is left when its product is no longer on the list. */
private const val FADED = 0.5f

/** What it cost before, and how much is saved. [label] is "MRP"; a seller's own usual price needs
 *  no name. */
data class Before(val paisa: Long, val percent: Int, val saving: String, val label: String? = null)

/** What a card says under the name. */
data class CardWords(val pricePaisa: Long?, val before: Before?, val line: String, val left: String? = null)

/** Every seller together: the best price at a door near them and how many sell it. Whether cash is taken
 *  depends on the district too, so a card only says when nobody takes it anywhere. */
fun cardWords(product: ProductSummary, t: Texts): CardWords {
    val price = product.bestPricePaisa
    val off = price?.let { discountPercent(it, product.mrpPaisa) }
    val sellers = if (product.inStock) t("catalog.sellers", "count" to product.offerCount) else t("catalog.outOfStock")
    val noCash = if (!product.codAvailable && product.inStock) " · " + cashWords(false, t) else ""
    return CardWords(
        pricePaisa = price,
        before = if (off == null || product.mrpPaisa == null) {
            null
        } else {
            Before(product.mrpPaisa, off, t("catalog.percentOff", "percent" to off), t("catalog.mrp"))
        },
        line = sellers + noCash,
    )
}

/** One seller's offer below its own usual price. */
fun cardWords(deal: DealItem, t: Texts) = CardWords(
    pricePaisa = deal.pricePaisa + deal.deliveryFeePaisa,
    before = Before(
        paisa = deal.usualPricePaisa + deal.deliveryFeePaisa,
        percent = deal.dropPercent,
        saving = t("deals.save", "amount" to formatNpr(deal.usualPricePaisa - deal.pricePaisa, t.language)),
    ),
    line = deal.sellerName,
)

/** One seller's offer in a festival sale. */
fun cardWords(item: SaleItem, t: Texts): CardWords {
    val percent = ((item.regularPricePaisa - item.salePricePaisa) * 100 / item.regularPricePaisa.coerceAtLeast(1)).toInt()
    return CardWords(
        pricePaisa = item.salePricePaisa + item.deliveryFeePaisa,
        before = Before(item.regularPricePaisa + item.deliveryFeePaisa, percent, t("sale.off", "percent" to percent)),
        line = item.sellerName,
        left = t("sale.unitsLeft", "count" to item.unitsLeft, "n" to item.unitsLeft),
    )
}

/** A product in a list, with its heart. The whole card opens it, at the offer or size in [to], and a
 *  screen reader reads it as one thing. [footer] is under it, for something to do with this product. */
@Composable
fun ProductCard(
    product: ProductSummary,
    modifier: Modifier = Modifier,
    to: Route.Product = Route.Product(product.slug),
    words: CardWords = cardWords(product, LocalTexts.current),
    note: String? = null,
    faded: Boolean = false,
    footer: (@Composable () -> Unit)? = null,
) {
    val name = LocalTexts.current.productName(product.nameEn, product.nameNe)
    Column(modifier) {
        val look = if (faded) Modifier.alpha(FADED) else Modifier
        Column(look.opensProduct(product, to, words.pricePaisa).padding(bottom = 8.dp)) {
            Box {
                Photo(
                    product.image,
                    Modifier.fillMaxWidth().aspectRatio(1f)
                        .clip(Corners.card).border(1.dp, Colours.rule, Corners.card),
                )
                SaveOnPhoto(product.slug, name, Modifier.align(Alignment.TopEnd))
            }
            About(product, name, words, note)
        }
        footer?.invoke()
    }
}

/** A tap opens the product, whose page grows out of this and starts with what the card knows. */
@Composable
fun Modifier.opensProduct(product: ProductSummary, to: Route.Product, pricePaisa: Long?): Modifier {
    val shop = LocalShop.current
    val go = LocalGo.current
    return opensPage {
        shop.glimpse = Glimpse(product, pricePaisa)
        go(to)
    }
}

/** A tap on this tile opens a page, which grows out of it. */
@Composable
fun Modifier.opensPage(open: () -> Unit): Modifier {
    val opening = rememberOpening()
    val touch = rememberTouch()
    return opens(opening).gives(touch).clip(Corners.card)
        .clickable(touch, LocalIndication.current) { opening(open) }
}

@Composable
private fun About(product: ProductSummary, name: String, words: CardWords, note: String?) {
    val t = LocalTexts.current
    Column(Modifier.padding(horizontal = 2.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
        Text(
            name,
            style = Shop.type.bodyBold,
            minLines = 2,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(top = 8.dp),
        )
        if (words.pricePaisa == null) {
            Text(t("catalog.unavailable"), style = Shop.type.small, color = Colours.inkSoft)
        } else {
            Price(words.pricePaisa, words.before)
        }
        Rating(product.ratingAverage, product.ratingCount)
        Text(
            words.line,
            style = Shop.type.small,
            color = Colours.inkSoft,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
        words.left?.let { Text(it, style = Shop.type.smallBold, color = Colours.madder) }
        note?.let {
            Text(it, style = Shop.type.smallBold, color = Colours.navyAction, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
    }
}

/** What one costs with delivery near the seller, and under it what it cost before. */
@Composable
private fun Price(paisa: Long, before: Before?) {
    val t = LocalTexts.current
    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(formatNpr(paisa, t.language), Modifier.alignByBaseline(), style = Shop.type.price)
        Text(t("catalog.withLocalDelivery"), Modifier.alignByBaseline(), style = Shop.type.small, color = Colours.inkSoft)
    }
    if (before == null) return
    FlowRow(
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp),
        itemVerticalAlignment = Alignment.CenterVertically,
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            before.label?.let { Text(it, style = Shop.type.small, color = Colours.inkSoft) }
            Text(
                formatNpr(before.paisa, t.language),
                style = Shop.type.small,
                color = Colours.inkSoft,
                textDecoration = TextDecoration.LineThrough,
            )
        }
        Saving(before.percent, before.saving)
    }
}

@Composable
fun Saving(percent: Int, words: String) {
    if (percent < RED_LABEL_FROM) {
        Text(words, style = Shop.type.smallBold, color = Colours.inkSoft)
        return
    }
    Text(
        words,
        style = Shop.type.smallBold,
        color = Colours.madder,
        modifier = Modifier.background(Colours.madderWash, Corners.small).padding(horizontal = 6.dp, vertical = 1.dp),
    )
}

/** One star, the average and how many: "4.5 (12)". Nothing before the first review. */
@Composable
fun Rating(average: Double?, count: Int, modifier: Modifier = Modifier) {
    if (average == null || count == 0) return
    val t = LocalTexts.current
    val spoken = t("catalog.ratingLabel", "average" to formatRating(average, t.language), "count" to count)
    Row(
        modifier.clearAndSetSemantics { contentDescription = spoken },
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(3.dp),
    ) {
        Icon(Icons.star, contentDescription = null, tint = Colours.goldStar, modifier = Modifier.size(15.dp))
        Text(
            "${formatRating(average, t.language)} (${formatNumber(count.toLong(), t.language)})",
            style = Shop.type.small,
            color = Colours.inkSoft,
        )
    }
}

/** The shape of a card, while the products are on their way. */
@Composable
fun WaitingCard(modifier: Modifier = Modifier) {
    Column(modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        WaitingBox(Modifier.fillMaxWidth().aspectRatio(1f), Corners.card)
        WaitingBox(Modifier.fillMaxWidth().height(18.dp))
        WaitingBox(Modifier.fillMaxWidth(0.6f).height(18.dp))
        WaitingBox(Modifier.fillMaxWidth(0.8f).height(14.dp).padding(bottom = 8.dp))
    }
}
