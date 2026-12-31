package com.cartmandu.shop.data

import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** The orders of whoever is asking: a buyer's, or a guest's from this phone. "Buy again" is in the
 *  [CartKeeper], because it changes the cart. */
class OrderDesk(private val api: Api, private val box: TokenBox) {

    /** What still moves comes first. Somebody who is new has no orders, and doesn't wait for that. */
    suspend fun list(q: String, status: String?, cursor: String?): Page<OrderSummary> {
        if (withContext(Dispatchers.IO) { box.now == Tokens() }) return Page(emptyList(), null)
        val page = api.get(
            OrderList.serializer(), "/orders",
            "q" to q.ifEmpty { null }, "status" to status, "active_first" to true, "cursor" to cursor,
        )
        return Page(page.items, page.nextCursor)
    }

    suspend fun order(id: String): OrderDetail = api.get(OrderDetail.serializer(), "/orders/$id")

    /** Only when the buyer asks for it, with the rider there. Safe to repeat. */
    suspend fun code(id: String): DeliveryCode =
        api.change(DeliveryCode.serializer(), "POST", "/orders/$id/delivery-code")

    /** Stops the code at once. */
    suspend fun somethingIsWrong(id: String, report: DoorProblemReport): OrderDetail =
        api.send(OrderDetail.serializer(), "POST", "/orders/$id/door-problem", report)

    suspend fun fineAfterAll(id: String): OrderDetail =
        api.change(OrderDetail.serializer(), "DELETE", "/orders/$id/door-problem")

    /** Always with the same key: a double tap cancels once. */
    suspend fun cancel(id: String, reason: String?): OrderDetail =
        api.send(OrderDetail.serializer(), "POST", "/orders/$id/cancel", CancelOrder(reason), "Idempotency-Key" to "cancel-$id")

    /** [kind]: return or problem. */
    suspend fun report(id: String, kind: String, report: IssueReport): OrderDetail = api.send(
        OrderDetail.serializer(), "POST", "/orders/$id/$kind", report,
        "Idempotency-Key" to UUID.randomUUID().toString(),
    )

    suspend fun receipt(id: String): Receipt = api.get(Receipt.serializer(), "/orders/$id/receipt")

    suspend fun giftSlip(id: String): GiftSlip = api.get(GiftSlip.serializer(), "/orders/$id/gift-slip")

    /** An order that was placed without an account, on any phone. */
    suspend fun find(number: String, phone: String): TrackedOrder =
        api.send(TrackedOrder.serializer(), "POST", "/orders/lookup", OrderLookup(number, phone))
}
