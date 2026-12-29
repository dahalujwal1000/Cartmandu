package com.cartmandu.shop.data

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonPrimitive

// What the server says about orders that are placed (docs/api/openapi.json). Every status is one of
// rules/OrderRules.kt.

@Serializable
data class OrderItem(
    val id: String,
    val productSlug: String,
    val nameEn: String,
    val nameNe: String?,
    val image: ProductImage?,
    val variantAttributes: Map<String, JsonPrimitive>,
    val unitPricePaisa: Long,
    val quantity: Int,
    val lineTotalPaisa: Long,
)

/** Not paid yet. The app can't pay online, so this leads to the website. */
@Serializable
data class PaymentDue(val method: String, val payBy: String)

/** One line in the list of orders. */
@Serializable
data class OrderSummary(
    val id: String,
    val number: String,
    val placedAt: String,
    val status: String,
    val sellerName: String,
    val itemCount: Int,
    val totalPaisa: Long,
    val firstItem: OrderItem?,
    val paymentDue: PaymentDue? = null,
    val pickup: Boolean? = null,
)

@Serializable
data class OrderList(val items: List<OrderSummary>, val nextCursor: String?)

/** [by]: buyer, seller, rider, admin or system. */
@Serializable
data class OrderEvent(val status: String, val at: String, val by: String, val reason: String?)

/** What the buyer found when they opened the parcel with the rider. */
@Serializable
data class DoorProblem(val problem: String)

/** [state]: sent, processing, manual or failed. */
@Serializable
data class Refund(val state: String, val amountPaisa: Long, val method: String)

/** The shop's side of a return or a report, told once. */
@Serializable
data class ShopAnswer(val text: String, val photos: List<PrivatePhoto>, val at: String)

/** A return ([kind] "return") or a report ("problem"), and what was said about it. [late]: the seller
 *  let [answerBy] pass. */
@Serializable
data class Issue(
    val kind: String,
    val reason: String,
    val details: String,
    val createdAt: String,
    val photos: List<PrivatePhoto> = emptyList(),
    val acceptedAt: String? = null,
    val acceptNote: String = "",
    val answer: ShopAnswer? = null,
    val answerBy: String? = null,
    val late: Boolean = false,
)

/** The days a parcel is expected on when it leaves too late for the promised ones. */
@Serializable
data class ExpectedDays(val earliestDate: String, val latestDate: String)

@Serializable
data class OrderDetail(
    val id: String,
    val number: String,
    val placedAt: String,
    val status: String,
    val paymentMethod: String,
    val sellerId: String,
    val sellerName: String,
    val totalPaisa: Long,
    val paymentDue: PaymentDue? = null,
    val deliveryCodeExpiresAt: String? = null,
    val deliveryCodeOnPage: Boolean = false,
    val doorProblem: DoorProblem? = null,
    val items: List<OrderItem>,
    val subtotalPaisa: Long,
    val deliveryFeePaisa: Long,
    val discountPaisa: Long,
    val depositPaisa: Long,
    val earliestDate: String,
    val latestDate: String,
    val shipBy: String? = null,
    val expectedNow: ExpectedDays? = null,
    val address: DeliveryAddress,
    val events: List<OrderEvent>,
    val canCancel: Boolean,
    val refund: Refund? = null,
    val canReturn: Boolean = false,
    val canReport: Boolean = false,
    val returnUntil: String? = null,
    val issues: List<Issue> = emptyList(),
    val cashRefundPaisa: Long = 0,
    val isGift: Boolean = false,
    val giftMessage: String? = null,
) {
    /** At a counter: nobody brings it to the address (ADR 0035). */
    val collected: Boolean get() = address.pickupPoint != null
}

/** The six digits for the rider. */
@Serializable
data class DeliveryCode(val code: String, val expiresAt: String)

@Serializable
data class DoorProblemReport(val problem: String, val note: String?)

@Serializable
data class CancelOrder(val reason: String?)

@Serializable
data class IssueReport(val reason: String, val details: String, val photoIds: List<String> = emptyList())

@Serializable
data class OrderLookup(val number: String, val phone: String)

@Serializable
data class TrackedItem(
    val productSlug: String,
    val nameEn: String,
    val nameNe: String?,
    val image: ProductImage?,
    val variantAttributes: Map<String, JsonPrimitive>,
    val quantity: Int,
)

@Serializable
data class TrackedEvent(val status: String, val at: String)

/** An order that was found by its number: only to look at. */
@Serializable
data class TrackedOrder(
    val number: String,
    val placedAt: String,
    val status: String,
    val paymentMethod: String,
    val sellerName: String,
    val items: List<TrackedItem>,
    val earliestDate: String,
    val latestDate: String,
    val events: List<TrackedEvent>,
    val pickup: Boolean? = null,
    val expectedNow: ExpectedDays? = null,
)

@Serializable
data class BoughtAgain(val quantity: Int)

/** [reason]: out_of_stock, no_seller, removed or cart_full. */
@Serializable
data class NotBoughtAgain(val nameEn: String, val nameNe: String?, val reason: String)

@Serializable
data class BuyAgainResult(val added: List<BoughtAgain>, val unavailable: List<NotBoughtAgain>, val cart: Cart)
