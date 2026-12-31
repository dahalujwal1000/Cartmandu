package com.cartmandu.shop

import com.cartmandu.shop.data.BoughtAgain
import com.cartmandu.shop.data.BuyAgainResult
import com.cartmandu.shop.data.CancelOrder
import com.cartmandu.shop.data.Cart
import com.cartmandu.shop.data.DeliveryAddress
import com.cartmandu.shop.data.DeliveryCode
import com.cartmandu.shop.data.DoorProblem
import com.cartmandu.shop.data.DoorProblemReport
import com.cartmandu.shop.data.GiftSlip
import com.cartmandu.shop.data.GiftSlipItem
import com.cartmandu.shop.data.Issue
import com.cartmandu.shop.data.IssueReport
import com.cartmandu.shop.data.Media
import com.cartmandu.shop.data.NotBoughtAgain
import com.cartmandu.shop.data.OrderDetail
import com.cartmandu.shop.data.OrderEvent
import com.cartmandu.shop.data.OrderItem
import com.cartmandu.shop.data.OrderList
import com.cartmandu.shop.data.OrderLookup
import com.cartmandu.shop.data.OrderSummary
import com.cartmandu.shop.data.PrivatePhoto
import com.cartmandu.shop.data.Receipt
import com.cartmandu.shop.data.TrackedEvent
import com.cartmandu.shop.data.TrackedItem
import com.cartmandu.shop.data.TrackedOrder
import com.cartmandu.shop.data.shopJson
import com.cartmandu.shop.rules.OrderStatus
import java.time.LocalDate
import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.serialization.json.JsonPrimitive
import mockwebserver3.MockResponse
import mockwebserver3.RecordedRequest

const val SOON = "2099-01-01T06:00:00Z"
const val LATER = "2099-01-01T08:00:00Z"

/** An order of the [FakeShop] with everything it has been through, the oldest first. */
fun order(id: String, vararg history: String, change: OrderDetail.() -> OrderDetail = { this }) = OrderDetail(
    id = id,
    number = "CM-00$id-1",
    placedAt = "2026-12-24T06:15:00Z",
    status = history.last(),
    paymentMethod = "cod",
    sellerId = "asha",
    sellerName = "Asha Store",
    totalPaisa = 169_000,
    items = listOf(
        OrderItem(
            "i-$id", "goldstar-032", "Goldstar 032 Shoes", "गोल्डस्टार जुत्ता", null,
            mapOf("size" to JsonPrimitive("EU 41")), 159_000, 1, 159_000,
        ),
    ),
    subtotalPaisa = 159_000,
    deliveryFeePaisa = 10_000,
    discountPaisa = 0,
    depositPaisa = 0,
    earliestDate = LocalDate.now().plusDays(3).toString(),
    latestDate = LocalDate.now().plusDays(5).toString(),
    address = DeliveryAddress(
        "Asha Rai", "9812345678", "Lalitpur", "Lalitpur Metropolitan City", 3, "Pulchowk", "Near the campus", emptyList(),
    ),
    events = history.map { OrderEvent(it, "2026-12-24T06:15:00Z", "system", null) },
    canCancel = history.last() in listOf(OrderStatus.PLACED, OrderStatus.CASH, OrderStatus.PAID),
).change()

/** What a buyer sent about an order, with links to the [photos]. */
fun issue(kind: String, reason: String = "damaged", details: String = "", vararg photos: String) =
    Issue(kind, reason, details, "2026-12-26T06:15:00Z", photos.map(::privatePhoto))

fun privatePhoto(id: String) = PrivatePhoto("/api/v1/media/evidence/$id/1200.webp", "/api/v1/media/evidence/$id/640.webp")

private fun receipt(of: OrderDetail) = Receipt(
    of.number, of.placedAt, of.paymentMethod, of.sellerName, "600000001", "Kathmandu", of.address.recipientName,
    "Pulchowk, Lalitpur", of.address.pickupPoint?.name, of.items, of.subtotalPaisa, of.deliveryFeePaisa,
    of.discountPaisa, of.totalPaisa, 19_442,
)

private fun giftSlip(of: OrderDetail) = GiftSlip(
    of.number, of.sellerName, of.address.recipientName, of.giftMessage,
    of.items.map { GiftSlipItem(it.nameEn, it.nameNe, it.variantAttributes, it.quantity) },
)

/** The orders of the [FakeShop]. Tests put them in and change them, as sellers and riders do. */
class FakeOrders {
    val all = CopyOnWriteArrayList<OrderDetail>()

    /** What was sent about an order: the path, the key against a second one, and the body. */
    val sent = CopyOnWriteArrayList<Triple<String, String?, Any>>()

    /** The photos that came with it: "image/jpeg a.jpg". The first one is called photo-1. */
    val photos = CopyOnWriteArrayList<String>()

    @Volatile var missing = listOf<NotBoughtAgain>()

    /** The live shop's older server does not say in lists and lookups that an order is collected. */
    @Volatile var saysPickup = true

    /** They belong to an account: nobody else finds them. */
    @Volatile var inAccount = false

    fun change(id: String, how: OrderDetail.() -> OrderDetail): OrderDetail {
        val at = all.indexOfFirst { it.id == id }
        return all[at].how().also { all[at] = it }
    }

    fun answer(path: String, request: RecordedRequest, cart: () -> Cart): MockResponse? {
        if (!path.startsWith("/orders")) return null
        val body = request.body?.utf8().orEmpty()
        val key = request.headers["Idempotency-Key"]
        if (path == "/orders") return json(list(request.url.queryParameter("q"), request.url.queryParameter("status")))
        if (path == "/orders/lookup") return find(shopJson.decodeFromString(body))
        val id = path.split("/")[2]
        val stranger = inAccount && request.headers["Authorization"] == null
        if (stranger || all.none { it.id == id }) return refusal(404, "order_not_found")
        fun note(what: Any) = sent.add(Triple(path, key, what))
        return when (path.removePrefix("/orders/$id")) {
            "" -> json(all.first { it.id == id })
            "/cancel" -> {
                note(shopJson.decodeFromString<CancelOrder>(body))
                json(change(id) { moved(OrderStatus.CANCELLED).copy(canCancel = false) })
            }
            "/receipt" -> json(receipt(all.first { it.id == id }))
            "/gift-slip" -> json(giftSlip(all.first { it.id == id }))
            "/delivery-code" -> json(DeliveryCode("482913", change(id) { copy(deliveryCodeExpiresAt = SOON) }.deliveryCodeExpiresAt!!))
            "/door-problem" -> json(
                if (request.method == "DELETE") {
                    change(id) { copy(doorProblem = null) }
                } else {
                    val report = shopJson.decodeFromString<DoorProblemReport>(body)
                    note(report)
                    change(id) { copy(doorProblem = DoorProblem(report.problem)) }
                },
            )
            "/return", "/problem" -> {
                val report = shopJson.decodeFromString<IssueReport>(body)
                note(report)
                val issue = issue(path.substringAfterLast("/"), report.reason, report.details, *report.photoIds.toTypedArray())
                json(change(id) { copy(canReturn = false, canReport = false, issues = issues + issue) })
            }
            "/photos" -> {
                photos += "${request.headers["Content-Type"]} $body"
                json(Media("photo-${photos.size}", "/api/v1/media/evidence/photo-${photos.size}/640.webp"), 201)
            }
            "/buy-again" -> json(BuyAgainResult(listOf(BoughtAgain(2)).filter { missing.isEmpty() }, missing, cart()))
            else -> null
        }
    }

    fun OrderDetail.moved(status: String) =
        copy(status = status, events = events + OrderEvent(status, "2026-12-26T06:15:00Z", "system", null))

    private fun list(q: String?, status: String?) = OrderList(
        all.filter { (q == null || q in it.number) && (status == null || status == it.status) }.map {
            OrderSummary(
                it.id, it.number, it.placedAt, it.status, it.sellerName, it.items.size, it.totalPaisa, it.items.first(), it.paymentDue,
                pickup(it),
            )
        },
        null,
    )

    private fun pickup(order: OrderDetail) = if (saysPickup) order.address.pickupPoint != null else null

    private fun find(asked: OrderLookup): MockResponse {
        val order = all.firstOrNull { it.number == asked.number && it.address.phone == asked.phone }
            ?: return refusal(404, "order_not_found")
        val items = order.items.map {
            TrackedItem(it.productSlug, it.nameEn, it.nameNe, it.image, it.variantAttributes, it.quantity)
        }
        return json(
            TrackedOrder(
                order.number, order.placedAt, order.status, order.paymentMethod, order.sellerName, items,
                order.earliestDate, order.latestDate, order.events.map { TrackedEvent(it.status, it.at) },
                pickup(order),
            ),
        )
    }
}
