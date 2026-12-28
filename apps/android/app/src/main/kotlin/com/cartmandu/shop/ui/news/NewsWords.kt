package com.cartmandu.shop.ui.news

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import com.cartmandu.shop.data.NewsItem
import com.cartmandu.shop.rules.formatNpr
import com.cartmandu.shop.texts.Texts
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Icons

/** The same meanings as the order badges. */
enum class NewsTone(val ground: Color, val ink: Color) {
    GOING(Colours.navyWash, Colours.navyAction),
    GOOD(Colours.juniperWash, Colours.juniper),
    ATTENTION(Colours.goldWash, Colours.goldInk),
    CLOSED(Colours.creamShade, Colours.inkSoft),
    MONEY(Colours.goldPale, Colours.goldStar),
    DISCOUNT(Colours.madderWash, Colours.madder),
}

class Look(val tone: NewsTone, val icon: () -> ImageVector)

/** The website's looks (notifications/kinds.ts), those for buyers. NewsWordsTest compares them. */
val LOOKS = mapOf(
    "buyer.order_confirmed" to Look(NewsTone.GOING) { Icons.check },
    "buyer.payment_received" to Look(NewsTone.MONEY) { Icons.money },
    "buyer.payment_expired" to Look(NewsTone.CLOSED) { Icons.clock },
    "buyer.order_cancelled" to Look(NewsTone.CLOSED) { Icons.cross },
    "buyer.order_not_sent" to Look(NewsTone.GOOD) { Icons.undo },
    "buyer.order_shipped" to Look(NewsTone.GOING) { Icons.scooter },
    "buyer.delivery_failed" to Look(NewsTone.ATTENTION) { Icons.scooter },
    "buyer.parcel_given_back" to Look(NewsTone.ATTENTION) { Icons.undo },
    "buyer.order_delivered" to Look(NewsTone.GOOD) { Icons.box },
    "buyer.order_disputed" to Look(NewsTone.ATTENTION) { Icons.shield },
    "buyer.return_accepted" to Look(NewsTone.GOOD) { Icons.undo },
    "buyer.return_contested" to Look(NewsTone.ATTENTION) { Icons.shield },
    "buyer.return_rejected" to Look(NewsTone.CLOSED) { Icons.undo },
    "buyer.order_refunded" to Look(NewsTone.GOOD) { Icons.undo },
    "buyer.dispute_released" to Look(NewsTone.CLOSED) { Icons.shield },
    "buyer.price_drop" to Look(NewsTone.DISCOUNT) { Icons.tag },
    "buyer.back_in_stock" to Look(NewsTone.GOOD) { Icons.heart },
    "buyer.question_answered" to Look(NewsTone.GOING) { Icons.chat },
    "buyer.complaint_answered" to Look(NewsTone.GOING) { Icons.megaphone },
    "buyer.pickup_ready" to Look(NewsTone.GOING) { Icons.pin },
)

private val UNKNOWN = Look(NewsTone.GOING) { Icons.bell }

/** The server can have a kind that this version of the app does not know yet. */
fun lookOf(item: NewsItem): Look = LOOKS[item.kind] ?: UNKNOWN

fun newsWords(item: NewsItem, t: Texts): String {
    val price = item.pricePaisa?.let { formatNpr(it, t.language) }.orEmpty()
    return newsWords(item.kind, item.orderNumber.orEmpty(), t, "name" to item.productName.orEmpty(), "price" to price)
}

fun newsWords(kind: String, number: String, t: Texts, vararg more: Pair<String, Any>): String {
    val key = "notifications.kinds.$kind"
    return if (t.has(key)) t(key, "number" to number, *more) else t("notifications.fallback", "number" to number)
}

/** Where a tap leads. Complaints have their page on the website only. */
sealed interface Place {
    data class InApp(val route: Route) : Place

    data class Website(val path: String) : Place
}

fun whereTo(item: NewsItem): Place? = when {
    item.kind == "buyer.complaint_answered" -> Place.Website("/complaints")
    item.kind == "buyer.question_answered" -> item.productSlug?.let { Place.InApp(Route.Questions(it, item.productName)) }
    item.productSlug != null -> Place.InApp(Route.Product(item.productSlug))
    item.orderId != null -> Place.InApp(Route.Order(item.orderId))
    else -> null
}
