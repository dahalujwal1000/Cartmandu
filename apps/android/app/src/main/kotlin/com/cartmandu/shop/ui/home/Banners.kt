package com.cartmandu.shop.ui.home

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.min
import com.cartmandu.shop.data.ProductImage
import com.cartmandu.shop.data.SaleEvent
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.opens
import com.cartmandu.shop.ui.parts.Clock
import com.cartmandu.shop.ui.parts.Photo
import com.cartmandu.shop.ui.parts.WholeWords
import com.cartmandu.shop.ui.parts.gives
import com.cartmandu.shop.ui.parts.rememberTouch
import com.cartmandu.shop.ui.rememberOpening
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

/** Navy and its two quiet neighbours, never two alike in a row (the website's hero). */
private val GROUNDS = listOf(Colours.navyDeep, Color(0xFF1F3557), Color(0xFF3A2950), Colours.navyDeep)
private const val PHOTO_SHARE = 0.36f
private val PHOTO_MOST = 168.dp

/** What the shop shows first: a running sale, then its collections. They move only by hand. */
@Composable
fun Banners(model: HomeModel, go: Go) {
    val sale = model.sale.value
    val count = COLLECTIONS.size + if (sale == null) 0 else 1
    val pager = rememberPagerState { count }
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        HorizontalPager(pager, pageSpacing = 12.dp) { page ->
            if (sale != null && page == 0) {
                SaleBanner(sale, model.photos(CRAFTS).firstOrNull()?.image, model.sale::refresh) { go(Route.Sale(sale.slug)) }
            } else {
                val i = page - if (sale == null) 0 else 1
                val (category, words) = COLLECTIONS[i]
                CollectionBanner(words, GROUNDS[i], model.photos(category).firstOrNull()?.image) {
                    go(Route.Products(category = category))
                }
            }
        }
        Dots(count, pager.currentPage)
    }
}

@Composable
private fun CollectionBanner(words: String, ground: Color, photo: ProductImage?, onOpen: () -> Unit) {
    val t = LocalTexts.current
    Banner(
        above = { Text(t("$words.category"), style = Shop.type.smallBold, color = Colours.gold) },
        title = if (words == "home.hero") t("home.hero.gifts") else t("$words.title"),
        action = t("$words.shop"),
        ground = ground,
        photo = photo,
        onOpen = onOpen,
    )
}

@Composable
private fun SaleBanner(sale: SaleEvent, photo: ProductImage?, onOver: () -> Unit, onOpen: () -> Unit) {
    val t = LocalTexts.current
    Banner(
        above = { Clock(t("sale.endsIn"), sale.endsAt, Shop.type.smallBold, Colours.gold, onOver) },
        title = t.productName(sale.nameEn, sale.nameNe),
        action = t("sale.shop"),
        ground = GROUNDS.first(),
        photo = photo,
        onOpen = onOpen,
    )
}

/** The whole banner is the button; the gold one inside only looks like it. */
@Composable
private fun Banner(
    above: @Composable () -> Unit,
    title: String,
    action: String,
    ground: Color,
    photo: ProductImage?,
    onOpen: () -> Unit,
) {
    val touch = rememberTouch()
    val opening = rememberOpening()
    Row(
        Modifier.opens(opening).gives(touch).fillMaxWidth().clip(Corners.card).background(ground)
            .clickable(touch, LocalIndication.current) { opening(onOpen) }
            .semantics(mergeDescendants = true) {}.heightIn(min = 156.dp).padding(14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            above()
            Text(title, style = Shop.type.hero, color = Colours.white, autoSize = WholeWords(Shop.type.hero.fontSize))
            Text(
                action,
                style = Shop.type.label,
                color = Colours.navyShell,
                autoSize = WholeWords(Shop.type.label.fontSize),
                modifier = Modifier.background(Colours.gold, Corners.small).padding(horizontal = 14.dp, vertical = 9.dp),
            )
        }
        val side = min(LocalWindowInfo.current.containerDpSize.width * PHOTO_SHARE, PHOTO_MOST)
        Photo(photo, Modifier.size(side).clip(Corners.card))
    }
}

@Composable
private fun Dots(count: Int, current: Int) {
    Row(
        Modifier.padding(top = 8.dp).clearAndSetSemantics {},
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        repeat(count) { i ->
            val width by animateDpAsState(if (i == current) 18.dp else 7.dp, label = "dot")
            val colour by animateColorAsState(if (i == current) Colours.navyDeep else Colours.rule, label = "dot")
            Box(Modifier.size(width, 7.dp).background(colour, Corners.pill))
        }
    }
}
