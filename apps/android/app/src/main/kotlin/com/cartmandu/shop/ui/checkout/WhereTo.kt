package com.cartmandu.shop.ui.checkout

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.data.DeliveryAddress
import com.cartmandu.shop.data.PickupPoint
import com.cartmandu.shop.data.Quote
import com.cartmandu.shop.ui.parts.InLine
import com.cartmandu.shop.ui.parts.WordButton
import com.cartmandu.shop.ui.parts.outOfDate
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

/** Where the order goes. For a counter that comes first, and the address only says who the recipient is.
 *  An [old] counter was right before the last change. */
@Composable
fun WhereTo(model: CheckoutModel, quote: Quote, old: Boolean) {
    val t = LocalTexts.current
    val point = quote.address.pickupPoint
    if (!model.collecting) {
        Block(t("checkout.deliveringTo")) {
            AddressWords(quote.address, t)
            HelpTheRider(quote.address.qualityFlags)
            WordButton(t("auth.panel.change"), model::backToAddress, InLine)
        }
        return
    }
    Block(t("checkout.pickup.at")) {
        Column(Modifier.outOfDate(old)) {
            if (point == null) Text(t("checkout.pickup.choose"), style = Shop.type.lead) else CounterWords(point)
        }
        Recipient(quote.address)
        WordButton(t("auth.panel.change"), model::backToAddress, InLine)
    }
}

/** Who comes for it. The address is only theirs: nothing goes there. */
@Composable
fun Recipient(address: DeliveryAddress) {
    val t = LocalTexts.current
    Column {
        Text(t("checkout.pickup.recipient"), style = Shop.type.small, color = Colours.inkSoft)
        AddressWords(address, t)
        Text(t("checkout.pickup.notThere"), style = Shop.type.small, color = Colours.inkSoft)
    }
}

@Composable
fun CounterWords(point: PickupPoint) {
    val t = LocalTexts.current
    Column {
        Text(point.name, style = Shop.type.label)
        Text("${point.address}, ${t.district(point.district)}", style = Shop.type.lead)
        Text(t("checkout.pickup.hours", "hours" to point.openingHours), style = Shop.type.lead)
        Text(point.phone, style = Shop.type.lead)
    }
}

/** The same in one line, beside the button: it is in sight wherever the page is scrolled to. */
@Composable
fun GoesTo(quote: Quote, modifier: Modifier) {
    val t = LocalTexts.current
    val to = quote.address
    val point = to.pickupPoint
    val place = "${point?.name ?: to.recipientName}, ${t.district(point?.district ?: to.district)}"
    val how = t(if (point == null) "checkout.deliveringTo" else "checkout.pickup.at")
    Row(modifier, Arrangement.spacedBy(6.dp), Alignment.CenterVertically) {
        Icon(Icons.pin, contentDescription = null, tint = Colours.navyAction, modifier = Modifier.size(18.dp))
        Text("$how: $place", style = Shop.type.small, maxLines = 2, overflow = TextOverflow.Ellipsis)
    }
}
