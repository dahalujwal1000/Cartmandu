package com.cartmandu.shop.ui.checkout

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.Screen
import com.cartmandu.shop.ui.news.PhoneNewsOffer
import com.cartmandu.shop.ui.orders.Arrival
import com.cartmandu.shop.ui.orders.Arriving
import com.cartmandu.shop.ui.orders.CopyNumber
import com.cartmandu.shop.ui.parts.GAP
import com.cartmandu.shop.ui.parts.MainButton
import com.cartmandu.shop.ui.parts.QuietButton
import com.cartmandu.shop.ui.parts.SIDE
import com.cartmandu.shop.ui.parts.Tile
import com.cartmandu.shop.ui.parts.TitleBar
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

/** The order is in. The buyer learns about the code now, not when it is already asked for, and gets the
 *  number of each parcel: with the number of the whole purchase nothing can be found. */
@Composable
fun ThanksScreen(order: Route.Thanks, go: Go) {
    val t = LocalTexts.current
    val pickup = order.counter != null
    val guest = LocalShop.current.session.user == null
    Screen({ TitleBar(t("checkout.title")) }) {
        Column(
            Modifier.verticalScroll(rememberScrollState()).padding(SIDE).navigationBarsPadding(),
            Arrangement.spacedBy(GAP),
        ) {
            Surface(shape = Corners.card, color = Colours.navyShell, contentColor = Colours.white) {
                Column(
                    Modifier.fillMaxWidth().padding(18.dp).semantics { liveRegion = LiveRegionMode.Polite },
                    Arrangement.spacedBy(8.dp),
                ) {
                    Tick()
                    Text(
                        t("orders.placed"),
                        style = Shop.type.title,
                        modifier = Modifier.semantics { heading() },
                    )
                    Text(t.handover(pickup, "orders.placedCod"), style = Shop.type.body)
                    HorizontalDivider(color = Colours.navyLine)
                    Text(t.handover(pickup, "orders.codeComing"), style = Shop.type.lead, color = Colours.goldWash)
                }
            }
            Tile {
                Column(Modifier.padding(14.dp), Arrangement.spacedBy(6.dp)) {
                    Text(t("orders.numbers", "count" to order.numbers.size), style = Shop.type.bodyBold)
                    Column { for (number in order.numbers) CopyNumber(number) }
                    if (order.counter != null) Text("${t("checkout.pickup.at")}: ${order.counter}", style = Shop.type.label)
                    if (order.earliest != null && order.latest != null) {
                        Arrival(Arriving(order.earliest, order.latest, pickup))
                    }
                    if (guest) Text(t("app.keepNumbers", "count" to order.numbers.size), style = Shop.type.lead, color = Colours.inkSoft)
                }
            }
            PhoneNewsOffer()
            MainButton(t("orders.title"), { go(Route.Orders) }, Modifier.fillMaxWidth())
            QuietButton(t("orders.startShopping"), { go(Route.Home) }, Modifier.fillMaxWidth())
        }
    }
}
