package com.cartmandu.shop.ui.seller

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.data.SellerShop
import com.cartmandu.shop.data.ShopRecord
import com.cartmandu.shop.ui.openWebsite
import com.cartmandu.shop.ui.parts.LinkRow
import com.cartmandu.shop.ui.parts.Sheet
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

/** How the orders went, why some did not go well, and how that is counted. */
@Composable
fun RecordSheet(seller: SellerShop, onClose: () -> Unit) {
    val t = LocalTexts.current
    Sheet(t("shops.record.title"), onClose) {
        Column(
            Modifier.verticalScroll(rememberScrollState()).padding(start = 20.dp, end = 20.dp, bottom = 20.dp),
            Arrangement.spacedBy(8.dp),
        ) {
            Record(seller)
            seller.record?.reasons()?.forEach { (reason, count) ->
                Text("• " + t("shops.record.$reason", "count" to count), style = Shop.type.lead)
            }
            Text(t("shops.record.how"), style = Shop.type.label, modifier = Modifier.padding(top = 8.dp))
            Text(t("shops.record.rules"), style = Shop.type.lead, color = Colours.inkSoft)
        }
    }
}

/** Only what happened. */
private fun ShopRecord.reasons() = listOf(
    "late" to late,
    "cancelled" to cancelled,
    "returned" to returned,
    "poorly_rated" to poorlyRated,
).filter { (_, count) -> count > 0 }

/** Who a buyer deals with: the registered business and its tax number. */
@Composable
fun BusinessSheet(seller: SellerShop, onClose: () -> Unit) {
    val t = LocalTexts.current
    Sheet(t("shops.business.title"), onClose) {
        Column(
            Modifier.verticalScroll(rememberScrollState()).padding(start = 20.dp, end = 20.dp, bottom = 20.dp),
            Arrangement.spacedBy(12.dp),
        ) {
            Line(t("shops.business.name"), seller.name)
            seller.panVatNumber?.let { Line(t("shops.business.pan"), t("shops.business.sample", "pan" to it)) }
            if (seller.vatRegistered) Line(t("shops.business.vat"), t("shops.business.vatYes"))
            seller.shipsFromDistrict?.let { Line(t("shops.business.district"), t.district(it)) }
            Text(
                t(if (seller.verified) "catalog.verifiedNote" else "shops.business.unchecked"),
                style = Shop.type.small,
                color = Colours.inkSoft,
            )
            Reach()
        }
    }
}

/** The shop itself can be asked on its page; about the shop, Cartmandu. The website has a link in the
 *  sentence. Here it is a line of its own, which a finger can hit. */
@Composable
private fun Reach() {
    val t = LocalTexts.current
    val context = LocalContext.current
    val shop = LocalShop.current
    val (words, complain) = t("shops.business.reach").split("<a>", "</a>")
    HorizontalDivider(color = Colours.rule)
    Column {
        Text(words.trim(), style = Shop.type.lead)
        LinkRow(complain, { openWebsite(context, shop.api.address("/complaints")) })
    }
}

@Composable
private fun Line(name: String, value: String) {
    Column(Modifier.semantics(mergeDescendants = true) {}) {
        Text(name, style = Shop.type.small, color = Colours.inkSoft)
        Text(value, style = Shop.type.bodyBold)
    }
}
