package com.cartmandu.shop.ui.seller

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.data.Load
import com.cartmandu.shop.data.Refused
import com.cartmandu.shop.data.SellerShop
import com.cartmandu.shop.data.value
import com.cartmandu.shop.rules.formatDate
import com.cartmandu.shop.rules.formatNumber
import com.cartmandu.shop.rules.formatRating
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.Screen
import com.cartmandu.shop.ui.browse.ProductsModel
import com.cartmandu.shop.ui.browse.ProductsScreen
import com.cartmandu.shop.ui.chat.MessageRow
import com.cartmandu.shop.ui.parts.CardPage
import com.cartmandu.shop.ui.parts.EmptyState
import com.cartmandu.shop.ui.parts.FailedState
import com.cartmandu.shop.ui.parts.MainButton
import com.cartmandu.shop.ui.parts.OpenRow
import com.cartmandu.shop.ui.parts.RecordLine
import com.cartmandu.shop.ui.parts.SearchBar
import com.cartmandu.shop.ui.parts.SectionTitle
import com.cartmandu.shop.ui.parts.Tile
import com.cartmandu.shop.ui.parts.WaitingBox
import com.cartmandu.shop.ui.parts.waitingCards
import com.cartmandu.shop.ui.parts.wide
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop
import java.io.IOException

private enum class Asked { RECORD, BUSINESS }

/** A shop: who they are, how they have done, and what they sell. [productsOf]: its list, which loads
 *  at the same time. */
@Composable
fun SellerScreen(model: SellerModel, productsOf: @Composable (String) -> ProductsModel, go: Go, onBack: () -> Unit) {
    val state = model.seller.state
    val products = model.slug?.let { productsOf(it) }
    if (state is Load.Ready && products != null) {
        ProductsScreen(products, go, onBack, model.seller::refresh) { Head(state.value, go) }
        return
    }
    Screen({ SearchBar(onSearch = { go(Route.Search()) }, onBack = onBack) }) {
        if (state is Load.Failed) {
            Failed(state.error, { model.seller.load() }, go)
        } else {
            CardPage(refreshing = false, onRefresh = {}) {
                wide("title") { WaitingBox(Modifier.fillMaxWidth().height(248.dp), Corners.card) }
                waitingCards()
            }
        }
    }
}

@Composable
private fun Failed(error: IOException, onRetry: () -> Unit, go: Go) {
    val t = LocalTexts.current
    val title = when {
        error is NoWayThere -> t("app.shopSellsNoneOfThese")
        error is Refused && error.gone -> t("shops.notFound")
        else -> return FailedState(error, onRetry)
    }
    EmptyState(Icons.box, title) { MainButton(t("catalog.seeAll"), { go(Route.Products()) }) }
}

@Composable
private fun Head(seller: SellerShop, go: Go) {
    val t = LocalTexts.current
    var asked by rememberSaveable { mutableStateOf<Asked?>(null) }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Tile {
            Column(Modifier.padding(14.dp), Arrangement.spacedBy(10.dp)) {
                Who(seller)
                Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    val rating = seller.ratingAverage?.let {
                        t("shops.ratingValue", "average" to formatRating(it, t.language), "count" to seller.ratingCount)
                    }
                    Fact(t("shops.rating"), rating ?: t("shops.noRatings"), Modifier.weight(1f))
                    Fact(t("shops.completed"), formatNumber(seller.ordersCompleted.toLong(), t.language), Modifier.weight(1f))
                }
            }
            HorizontalDivider(color = Colours.rule)
            MessageRow(Route.NewTalk(seller.name, seller = seller.sellerId), go, Modifier.padding(horizontal = 14.dp))
            HorizontalDivider(color = Colours.rule)
            OpenRow({ asked = Asked.RECORD }) { Record(seller) }
            HorizontalDivider(color = Colours.rule)
            OpenRow({ asked = Asked.BUSINESS }) {
                Text(t("shops.business.title"), style = Shop.type.label, color = Colours.navyAction)
            }
        }
        SectionTitle(t("shops.products"))
    }
    when (asked) {
        Asked.RECORD -> RecordSheet(seller) { asked = null }
        Asked.BUSINESS -> BusinessSheet(seller) { asked = null }
        null -> Unit
    }
}

@Composable
private fun Who(seller: SellerShop) {
    val t = LocalTexts.current
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(seller.name, style = Shop.type.title, modifier = Modifier.semantics { heading() })
        FlowRow(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            if (seller.verified) Text(t("catalog.verifiedSeller"), style = Shop.type.label, color = Colours.juniper)
            seller.shipsFromDistrict?.let { Plain(t("shops.shipsFrom", "district" to it)) }
            seller.memberSince?.let {
                Plain(t("shops.memberSince", "date" to formatDate(it, t.language)))
            }
        }
    }
}

@Composable
private fun Plain(words: String) = Text(words, style = Shop.type.lead, color = Colours.inkSoft)

@Composable
private fun Fact(name: String, value: String, modifier: Modifier = Modifier) {
    Column(modifier.semantics(mergeDescendants = true) {}) {
        Text(name, style = Shop.type.small, color = Colours.inkSoft)
        Text(value, style = Shop.type.label)
    }
}

/** How the orders went, or from when on that can be told. */
@Composable
fun Record(seller: SellerShop) {
    val record = seller.record
    if (record != null) return RecordLine(record.good, record.orders, large = true)
    Text(LocalTexts.current("shops.record.none", "count" to seller.recordFrom), style = Shop.type.lead, color = Colours.inkSoft)
}
